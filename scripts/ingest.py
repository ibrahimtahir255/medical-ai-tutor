import os
import time
from math import sqrt
from pathlib import Path

import chromadb
import google.generativeai as genai
from chromadb.config import Settings
from chromadb.errors import InvalidDimensionException
from google.api_core.exceptions import DeadlineExceeded, NotFound, ResourceExhausted, ServiceUnavailable
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "prompt-data"

COLLECTION_NAME = "medairag"

load_dotenv(dotenv_path=ROOT / ".env")


def get_collection():
    persist_dir = os.getenv("CHROMA_PERSIST_DIR", str(ROOT / "data" / "chroma"))
    client = chromadb.PersistentClient(
        path=persist_dir,
        settings=Settings(anonymized_telemetry=False),
    )
    backend = os.getenv("EMBEDDING_BACKEND", "gemini").strip().lower()
    if backend == "local":
        embedder = LocalEmbeddingFunction()
    else:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            print("GEMINI_API_KEY missing. Falling back to local embeddings.", flush=True)
            embedder = LocalEmbeddingFunction()
        else:
            genai.configure(api_key=api_key)
            embedder = GeminiEmbeddingFunction(
                model_name=os.getenv("GEMINI_EMBED_MODEL", "models/gemini-embedding-001"),
            )
    return client.get_or_create_collection(
        name=COLLECTION_NAME,
        embedding_function=embedder,
        metadata={"hnsw:space": "cosine"},
    )


def reset_collection() -> None:
    persist_dir = os.getenv("CHROMA_PERSIST_DIR", str(ROOT / "data" / "chroma"))
    client = chromadb.PersistentClient(
        path=persist_dir,
        settings=Settings(anonymized_telemetry=False),
    )
    try:
        client.delete_collection(name=COLLECTION_NAME)
    except Exception:
        pass


def chunk_text(text: str, max_chars: int = 800) -> list[str]:
    chunks = []
    current = []
    count = 0
    for paragraph in [p.strip() for p in text.split("\n\n") if p.strip()]:
        if count + len(paragraph) + 2 > max_chars and current:
            chunks.append("\n\n".join(current))
            current = [paragraph]
            count = len(paragraph)
        else:
            current.append(paragraph)
            count += len(paragraph) + 2
    if current:
        chunks.append("\n\n".join(current))
    return chunks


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


def iter_docs():
    for path in sorted(DATA_DIR.glob("*.md")):
        content = path.read_text(encoding="utf-8").strip()
        if not content:
            continue
        section = None
        buffer = []
        for line in content.splitlines():
            if line.startswith("#"):
                if buffer:
                    yield path.name, section or "", "\n".join(buffer).strip()
                    buffer = []
                section = line.lstrip("#").strip()
                continue
            buffer.append(line)
        if buffer:
            yield path.name, section or "", "\n".join(buffer).strip()


def main():
    collection = get_collection()
    ids = []
    documents = []
    metadatas = []

    for filename, section, content in iter_docs():
        for idx, chunk in enumerate(chunk_text(content)):
            doc_id = f"{filename}-{section}-{idx}" if section else f"{filename}-{idx}"
            ids.append(doc_id)
            documents.append(chunk)
            metadatas.append({"source": filename, "section": section})

    if not documents:
        print("No documents to ingest.")
        return

    print(f"Prepared {len(documents)} chunks. Ingesting into '{COLLECTION_NAME}'...")
    try:
        collection.upsert(ids=ids, documents=documents, metadatas=metadatas)
    except InvalidDimensionException:
        print(
            "Collection embedding dimension mismatch detected. Recreating collection and retrying...",
            flush=True,
        )
        reset_collection()
        collection = get_collection()
        collection.upsert(ids=ids, documents=documents, metadatas=metadatas)
    except Exception as exc:
        raise RuntimeError(f"Ingestion failed during upsert: {exc}") from exc
    print(f"Ingested {len(documents)} chunks into {COLLECTION_NAME}.")


if __name__ == "__main__":
    main()
