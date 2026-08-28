import importlib.util
from pathlib import Path
from types import SimpleNamespace

from app.retrieval import DocumentRetriever, MAX_TOP_K


class MappingResult:
    def __init__(self, records):
        self.records = records

    def mappings(self):
        return self

    def all(self):
        return self.records


class FakeConnection:
    def __init__(self, records, captured):
        self.records = records
        self.captured = captured

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return None

    def execute(self, statement, parameters):
        self.captured.update(parameters)
        self.captured["sql"] = str(statement)
        return MappingResult(self.records)


class FakeEngine:
    def __init__(self, records):
        self.records = records
        self.captured = {}

    def connect(self):
        return FakeConnection(self.records, self.captured)


class FakeEmbeddings:
    def create(self, **kwargs):
        return SimpleNamespace(data=[SimpleNamespace(embedding=[0.1, 0.2])])


def test_retrieval_filters_metadata_and_caps_top_k() -> None:
    records = [{
        "document_id": "DOC-0001",
        "document_type": "work_order_note",
        "title": "Synthetic labor note",
        "content": "Relevant synthetic labor note.",
        "relationship": "work_order",
    }]
    engine = FakeEngine(records)
    client = SimpleNamespace(embeddings=FakeEmbeddings())
    retriever = DocumentRetriever(engine, client, "embedding-model")

    chunks = retriever.retrieve(
        work_order_id="WO-000004",
        asset_id="AST-0001",
        query="cost overrun labor",
        top_k=20,
    )

    assert len(chunks) == 1
    assert chunks[0].document_id == "DOC-0001"
    assert chunks[0].title == "Synthetic labor note"
    assert engine.captured["work_order_id"] == "WO-000004"
    assert engine.captured["asset_id"] == "AST-0001"
    assert engine.captured["limit"] == MAX_TOP_K == 3
    assert "work_order_id = :work_order_id" in engine.captured["sql"]
    assert "asset_id = :asset_id" in engine.captured["sql"]


def test_retrieval_no_document_case() -> None:
    engine = FakeEngine([])
    retriever = DocumentRetriever(
        engine, SimpleNamespace(embeddings=FakeEmbeddings()), "embedding-model"
    )

    assert retriever.retrieve(
        work_order_id="WO-NONE",
        asset_id="AST-NONE",
        query="no matching evidence",
    ) == []


def test_retrieval_without_metadata_filters_searches_all_documents() -> None:
    engine = FakeEngine([])
    retriever = DocumentRetriever(
        engine, SimpleNamespace(embeddings=FakeEmbeddings()), "embedding-model"
    )

    retriever.retrieve(
        work_order_id=None,
        asset_id=None,
        query="synthetic guidance",
    )

    assert engine.captured["work_order_id"] is None
    assert engine.captured["asset_id"] is None
    assert ":work_order_id IS NULL" in engine.captured["sql"]


def test_document_ingestion_builds_one_chunk_per_document(tmp_path: Path) -> None:
    script = Path(__file__).resolve().parents[3] / "scripts" / "ingest_rag_documents.py"
    spec = importlib.util.spec_from_file_location("ingest_rag_documents", script)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    corpus = tmp_path / "documents.jsonl"
    corpus.write_text(
        '{"document_id":"DOC-TEST","document_type":"work_order_note",'
        '"work_order_id":"WO-TEST","asset_id":"AST-TEST",'
        '"title":"Synthetic test","text":"Short synthetic evidence."}\n',
        encoding="utf-8",
    )

    documents = module.load_documents(corpus)
    chunks = module.build_chunks(documents)

    assert len(chunks) == len(documents) == 1
    assert chunks[0]["chunk_id"] == "CHUNK-DOC-TEST"
    assert len(chunks[0]["content_hash"]) == 64
