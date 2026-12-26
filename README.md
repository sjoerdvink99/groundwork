![Groundwork teaser](docs/teaser.png)

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Python](https://img.shields.io/badge/python-3.12-blue.svg)](https://python.org)
[![TypeScript](https://img.shields.io/badge/typescript-5.6-blue.svg)](https://typescriptlang.org)

# Groundwork

Groundwork helps people reason over a set of documents together with a language model. There is no
chat window. You and the model work on the same argument graph.

The graph follows Toulmin's model of argument. Groundwork reads your documents and extracts claims,
grounds, warrants, backing, qualifiers, and rebuttals. You then write your own claims, find the
evidence for and against them, and correct the model where it is wrong. Every component links back to
the passage it came from.

## What you can do

- **See the corpus.** Four maps place claims, evidence, warrants, and rebuttals by meaning.
- **Test a claim.** Write a claim and Groundwork finds the evidence that supports or opposes it.
- **Compare claims.** Weigh competing claims against the same evidence.
- **Correct the model.** Change a judgment and the count updates at once. Every edit can be undone.
- **Check the source.** Open any component in the document it came from.
- **Export.** Save the result as a report that includes the steps you took.

## Quick start

You need [Docker](https://docs.docker.com/get-docker/), [uv](https://docs.astral.sh/uv/),
[Bun](https://bun.sh), and [Ollama](https://ollama.com).

```bash
ollama pull llama3.1:8b
ollama pull nomic-embed-text

cp .env.example .env
make setup
make infra
make corpus-load
make dev
```

Open `http://localhost:5173` and pick a corpus.

`make corpus-load` restores two example corpora, Immunology and Legal, so you can start without
running an extraction. It replaces the local Groundwork database. To start with an empty database,
run `make db-migrate` instead.

The original files of the examples are not in this repository. Only a new extraction needs them.

## Use your own documents

Create a project in the browser, upload PDF or DOCX files in the Sources window, and choose
**Extract arguments**. The document count in the navigation bar opens that window.

You can also run the extraction from the command line, for example on a machine with a GPU.

```bash
make pipeline ARGS="path/to/docs --name 'My corpus' --use-case science --focus 'what matters to you'"
```

Coding agents can do this with the `extract-corpus` skill in `.agents/skills`. It prepares the run,
starts it, and checks the result.

Extraction makes many model calls. Six papers took about an hour and a half in our Immunology run.

## Choose a model

Groundwork uses Llama 3.1 8B through Ollama by default. In the browser you can switch extraction and
analysis to Claude, another local model, or OpenAI, each on its own. An API key you enter there stays
in server memory and is never written to disk.

Claude uses the [Claude Code](https://code.claude.com) login on your computer and needs no API key.
Set `LLM_PROVIDER=claude` in `.env` to make it the default. Calls count toward your own plan, so do
not use this option on a server for other people. Embeddings still use Ollama.

To change the default, edit `.env`. Any endpoint that follows the OpenAI API works.

## Documentation

| Document | Contents |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | The parts of the system and how they fit together |
| [Workbench](docs/workbench.md) | The interface and how it behaves |
| [Agent](docs/agent.md) | How the model is used and how its output is checked |
| [Formalism](docs/formalism.md) | The graph grammar behind every edit |
| [Ingestion pipeline](docs/ingestion-pipeline.md) | How documents become arguments |
| [Corpora](corpora/README.md) | How to save, share, and load extracted corpora |
| [Deployment](deployment/README.md) | How to run Groundwork on a server |
| [Contributing](CONTRIBUTING.md) | How to work on the code |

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


## License

MIT. See [LICENSE](LICENSE).
