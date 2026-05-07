# Current Issue Prompt

Implement a RoleSift scan-tier consistency improvement:

1. Starter / Quick Check should have a slightly stronger Summary experience. It should include a concise overall summary, top signals, more than one visible caution where available, next action, and light tailoring/improvement guidance.
2. Plus / Profile Match and Pro / Application Strategy should keep the same Summary format as Starter, with higher-tier context improving the content where profile evidence is available.
3. Higher-tier scans must keep their extra tabs and value. The tier system should feel consistent: Starter shows the shared Summary, while Plus and Pro unlock additional tabs and deeper analysis.

Implementation constraints:

- Preserve scan type values: `quick`, `full`, `deep`.
- Do not change scan costs, credit logic, auth, or backend billing behaviour.
- Do not reveal Plus-only or Pro-only analysis inside Starter; Starter cautions should stay at visible listing uncertainty / broad blocker level.
- Keep old cached scan results renderable by deriving summary cautions when the model does not provide them.
- Verify syntax/build with the existing project scripts.
