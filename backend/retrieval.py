import os
from typing import Any

import chromadb
import google.generativeai as genai
from google.api_core.exceptions import NotFound

COLLECTION_NAME = "medairag"


def _get_client() -> chromadb.Client:
    persist_dir = os.getenv("CHROMA_PERSIST_DIR", "data/chroma")
    return chromadb.PersistentClient(path=persist_dir)


def _get_embedder() -> Any:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise ValueError("GEMINI_API_KEY not set")
    genai.configure(api_key=api_key)
    # Default to the current GA Gemini embedding model.
    model = os.getenv("GEMINI_EMBED_MODEL", "models/gemini-embedding-001")
    return GeminiEmbeddingFunction(model_name=model)


class GeminiEmbeddingFunction:
    def __init__(self, model_name: str) -> None:
        if model_name.startswith("models/") or model_name.startswith("tunedModels/"):
            self.model_name = model_name
        else:
            self.model_name = f"models/{model_name}"

    def __call__(self, input: list[str]) -> list[list[float]]:
        embeddings = []
        for text in input:
            try:
                result = genai.embed_content(model=self.model_name, content=text)
            except NotFound:
                # Fallback to a known stable model if the requested one isn't available.
                if self.model_name != "models/gemini-embedding-001":
                    result = genai.embed_content(model="models/gemini-embedding-001", content=text)
                else:
                    raise
            if isinstance(result, dict):
                embedding = result.get("embedding", [])
            else:
                embedding = result.embedding
            embeddings.append(embedding)
        return embeddings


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
