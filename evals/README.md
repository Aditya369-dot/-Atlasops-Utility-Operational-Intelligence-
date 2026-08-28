# AtlasOps AI Evaluations

This suite measures structured-output validity, citation integrity, rule-based grounding, uncertainty, status-aware language, token use, latency, retrieval behavior, and operational safety across synthetic cost-overrun cases.

Offline mock mode is the default and makes no OpenAI calls:

```powershell
python evals/run_evals.py
python -m pytest evals/test_evals.py
```

Live mode is optional, requires the local FastAPI server and configured OpenAI access, consumes API tokens, and is capped at three representative cases:

```powershell
python evals/run_evals.py --live --limit 3
```

One live batch writes sanitized `results/live_summary.json` and `results/live_cases.json`. It uses the production investigation endpoint and never creates, approves, or executes actions.

The project target is no more than 2,000 average total tokens per investigation. Pricing is not estimated unless a separate verified pricing configuration is introduced. These transparent heuristics test known contracts and unsupported concepts; they are not a substitute for broader human review or production evaluation.
