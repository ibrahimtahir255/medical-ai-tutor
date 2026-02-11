import os
from pathlib import Path

import chromadb
import google.generativeai as genai
from google.api_core.exceptions import NotFound
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "prompt-data"

COLLECTION_NAME = "medairag"

load_dotenv(dotenv_path=ROOT / ".env")


def get_collection():
    persist_dir = os.getenv("CHROMA_PERSIST_DIR", str(ROOT / "data" / "chroma"))
    client = chromadb.PersistentClient(path=persist_dir)
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise ValueError("GEMINI_API_KEY not set")
    genai.configure(api_key=api_key)
    embedder = GeminiEmbeddingFunction(
        model_name=os.getenv("GEMINI_EMBED_MODEL", "models/gemini-embedding-001"),
    )
    return client.get_or_create_collection(
        name=COLLECTION_NAME,
        embedding_function=embedder,
        metadata={"hnsw:space": "cosine"},
    )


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

    def __call__(self, input: list[str]) -> list[list[float]]:
        embeddings = []
        for text in input:
            try:
                result = genai.embed_content(model=self.model_name, content=text)
            except NotFound:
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

    collection.upsert(ids=ids, documents=documents, metadatas=metadatas)
    print(f"Ingested {len(documents)} chunks into {COLLECTION_NAME}.")


if __name__ == "__main__":
    main()
