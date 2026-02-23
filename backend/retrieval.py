import os
import time
from math import sqrt
from typing import Any

import chromadb
import google.generativeai as genai
from chromadb.config import Settings
from google.api_core.exceptions import DeadlineExceeded, NotFound, ResourceExhausted, ServiceUnavailable

COLLECTION_NAME = "medairag"


def _get_client() -> chromadb.Client:
    persist_dir = os.getenv("CHROMA_PERSIST_DIR", "data/chroma")
    return chromadb.PersistentClient(
        path=persist_dir,
        settings=Settings(anonymized_telemetry=False),
    )


def _get_embedder() -> Any:
    backend = os.getenv("EMBEDDING_BACKEND", "gemini").strip().lower()
    if backend == "local":
        return LocalEmbeddingFunction()

    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        return LocalEmbeddingFunction()
    genai.configure(api_key=api_key)
    model = os.getenv("GEMINI_EMBED_MODEL", "models/gemini-embedding-001")
    return GeminiEmbeddingFunction(model_name=model)


class GeminiEmbeddingFunction:
    def __init__(self, model_name: str) -> None:
        if model_name.startswith("models/") or model_name.startswith("tunedModels/"):
            self.model_name = model_name
        else:
            self.model_name = f"models/{model_name}"

    def _embed_one(self, text: str) -> list[float]:
        candidate_models = [self.model_name]
        if self.model_name != "models/gemini-embedding-001":
            candidate_models.append("models/gemini-embedding-001")

        last_error = None
        for model in candidate_models:
            for attempt in range(2):
                try:
                    result = genai.embed_content(
                        model=model,
                        content=text,
                        request_options={"timeout": 12},
                    )
                    if isinstance(result, dict):
                        return result.get("embedding", [])
                    return result.embedding
                except NotFound as exc:
                    last_error = exc
                    break
                except (DeadlineExceeded, ServiceUnavailable, ResourceExhausted) as exc:
                    last_error = exc
                    time.sleep(1 + attempt)
                    continue
                except Exception as exc:
                    raise RuntimeError(f"Embedding request failed for model '{model}': {exc}") from exc

        raise RuntimeError(
            "Unable to generate embeddings. Verify GEMINI_API_KEY, model name, and network access."
        ) from last_error

    def __call__(self, input: list[str]) -> list[list[float]]:
        return [self._embed_one(text) for text in input]


class LocalEmbeddingFunction:
    def __call__(self, input: list[str]) -> list[list[float]]:
        vectors = []
        for text in input:
            vec = [0.0] * 256
            for idx, byte in enumerate(text.encode("utf-8")):
                vec[(byte + idx) % 256] += 1.0
            norm = sqrt(sum(v * v for v in vec)) or 1.0
            vectors.append([v / norm for v in vec])
        return vectors


def get_collection():
    client = _get_client()
    embedder = _get_embedder()
    return client.get_or_create_collection(
        name=COLLECTION_NAME,
        embedding_function=embedder,
        metadata={"hnsw:space": "cosine"},
    )


def retrieve(query: str, k: int = 4) -> list[dict[str, Any]]:
    collection = get_collection()
    results = collection.query(query_texts=[query], n_results=k)
    docs = []
    for idx, doc in enumerate(results.get("documents", [[]])[0]):
        metadata = results.get("metadatas", [[]])[0][idx] if results.get("metadatas") else {}
        docs.append(
            {
                "content": doc,
                "metadata": metadata or {},
            }
        )
    return docs
