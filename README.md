![Groundwork teaser](docs/teaser.png)

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Python](https://img.shields.io/badge/python-3.12-blue.svg)](https://python.org)
[![TypeScript](https://img.shields.io/badge/typescript-5.6-blue.svg)](https://typescriptlang.org)

Groundwork is a visual analytics system for exploring Toulmin argumentation structures in document corpora. It extracts six argument components — Claim, Grounds, Warrant, Backing, Qualifier, and Rebuttal — from scientific and policy texts, stores them as a relational argument graph, and exposes them through coordinated views: semantic scatterplots of the argument space, a reasoning workbench where analysts author and test hypotheses against the corpus, and a source reader linking every component back to its passage. It targets three use cases: intelligence analysis, scientific review, and policy analysis.

---

## Architecture

| Layer    | Technology                                                     |
| -------- | -------------------------------------------------------------- |
| Frontend | React 19, TypeScript, Vite, TanStack Router, TanStack Query    |
| State    | Zustand, immer                                                 |
| Backend  | FastAPI, SQLAlchemy 2.0 async, Alembic                         |
| Database | PostgreSQL 16                                                  |
| Vectors  | Qdrant                                                         |
| Queue    | Celery, Redis 7                                                |
| Storage  | MinIO (S3 compatible)                                          |
| LLM      | Llama 3.1 8B via Ollama (local), nomic-embed-text (embeddings) |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full picture.

---

## Setup

```bash
cp .env.example .env          # configure environment variables
make infra                    # start PostgreSQL, Qdrant, Redis, MinIO
make setup                    # install all dependencies (uv + bun)
make db-migrate               # run Alembic migrations
make dev                      # start API, worker, and web in parallel
```

Open `http://localhost:5173`. Create a project, upload documents, and run the pipeline to extract argument structures.

### LLM configuration

By default Groundwork runs Llama 3.1 8B locally via Ollama (`OPENAI_BASE_URL=http://localhost:11434/v1`) with nomic-embed-text embeddings (768 dim). Any OpenAI-compatible endpoint works: point `OPENAI_BASE_URL` at it (vLLM, a remote GPU box, …). For hosted OpenAI, set `OPENAI_BASE_URL=` (empty), `OPENAI_API_KEY=sk-...`, `OPENAI_MODEL=gpt-4o`, `OPENAI_EMBEDDING_MODEL=text-embedding-3-small`, and `QDRANT_EMBEDDING_DIM=1536` in `.env`.

### Standalone extraction pipeline

The whole pipeline also runs as a single command, without the API or Celery — useful on a GPU machine:

```bash
make pipeline ARGS="path/to/docs --name 'My corpus' --use-case science --focus 'what matters to you'"
```

It ingests a directory of `.pdf/.docx/.txt/.md` files, creates the corpus, and runs every stage in-process, printing a component-count summary. Requires `make infra` and an LLM endpoint in the environment.

---

## Make targets

```bash
make infra          # start infrastructure
make infra-down     # stop infrastructure
make setup          # install dependencies
make db-migrate     # run migrations
make db-generate    # generate new migration (msg=...)
make dev            # start all services
make pipeline       # run the extraction pipeline on a directory (ARGS=...)
make lint           # lint Python + TypeScript
make format         # auto-format Python + TypeScript
make typecheck      # pyright + tsc
make test           # run all tests
```

---

## Citation

If you use Groundwork in your research, please cite [our paper](https://arxiv.org/abs/2611.09840):

```bibtex
@misc{vink2026groundwork,
  title         = {GroundWork: Bridging Human and LLM Reasoning Through a Structured Argumentation Model},
  author        = {Sjoerd Vink and Byungmoo Kim and Michael Behrisch and Adam Coscia and Remco Chang},
  year          = {2026},
  eprint        = {2611.09840},
  archivePrefix = {arXiv},
  primaryClass  = {cs.HC},
  url           = {https://arxiv.org/abs/2611.09840}
}
```

---

## License

MIT. See [LICENSE](LICENSE).
