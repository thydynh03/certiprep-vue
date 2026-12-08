# Question bank provenance

CertiPrep questions are practice material. The identifiers and domain labels describe certification study tracks. Scores, duration and passing rules are simulation settings.

| Bank | Content in this repository | Item IDs |
| --- | --- | --- |
| SAA-C03 | 65 original scenarios and explanations. The four domains contain 19 secure, 17 resilient, 16 high-performing and 13 cost-optimized architecture questions. | `saa-original-01` to `saa-original-65` |
| AI-102 | 25 original scenarios and explanations for a legacy Azure AI Engineer study track. The bank includes single response, multiple response, drag-and-drop and Yes/No items. | `ai102-original-01` to `ai102-original-25` |

The initial SAA-C03 bank had been imported from a separate repository and its provenance was unverified. This release replaces that pool in full. Its importer and report are retired. Historical Git objects retain prior revisions, so material from those revisions should be treated as unverified.

Other banks are unchanged by this revision. For new items, use original scenarios, technically distinct distractors and a rationale. Associate each item with a configured domain and use a globally unique ID. Run `npm test -- tests/banks.test.ts` to validate IDs, answer keys and domain coverage. Use fresh item IDs when replacing older questions to keep saved references interpretable.
