-- 质量核对结果的抽查上下文（批次 B 质量治理切片 14）。
-- A spot check rebuilds a rule's statements after the run, so the result row keeps what that takes:
-- the datasource the rule was checked against, the filter it ran under, and its checked columns as a
-- JSON array (the display column joins them with commas, which a column name may itself contain).
-- All three are nullable additive columns; the rule form was already stored with the result.
ALTER TABLE dpp_evaluate_log ADD COLUMN datasource_id BIGINT;
ALTER TABLE dpp_evaluate_log ADD COLUMN where_clause VARCHAR(2000);
ALTER TABLE dpp_evaluate_log ADD COLUMN rule_columns JSONB;
