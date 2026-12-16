# AtlasOps Cost-Overrun Model

This offline training pipeline predicts the synthetic `significant_cost_overrun`
target from `staging.mart_work_order_investigation` in PostgreSQL.

Features are limited to pre-outcome work, scope/equipment (asset), crew, estimate, and assignment-time
material context: work type, priority, asset type, condition, criticality, failure
and history counts, asset age, crew experience, estimated hours and cost, and
material line/shortage indicators. `committed_cost` is excluded because the
synthetic generator derives it partly from actual cost.

All final-cost, cost-record, actual-labor, completion, target, and committed-cost
fields are excluded to prevent leakage. Training uses an 80/20 stratified split
with random state 42 and compares class-balanced logistic regression with a modest
class-balanced random forest. Selection prioritizes ROC-AUC and positive-class
recall, then precision, interpretability, and simplicity.

Create a virtual environment, install `ml/requirements.txt`, and run from the
project root:

```powershell
python ml/train_cost_overrun.py
```

The selected pipeline and metadata are saved to
`ml/artifacts/cost_overrun_model.joblib` and
`ml/artifacts/cost_overrun_model_metadata.json`. The script prints the complete
evaluation and selected model; recorded results are generated from synthetic data.

## V1 evaluation

The majority-class baseline accuracy is 0.7290. On the same 1,000-row test set,
logistic regression achieved accuracy 0.6940, precision 0.4555, recall 0.6605,
F1 0.5392, and ROC-AUC 0.7455. Random forest achieved accuracy 0.6890,
precision 0.4492, recall 0.6531, F1 0.5323, and ROC-AUC 0.7376. (Retrained on
the construction version of the synthetic data; same features, same seed.)

Logistic regression is the selected V1 model because it provides better ROC-AUC,
positive-class recall, and precision here while remaining simpler to interpret.
