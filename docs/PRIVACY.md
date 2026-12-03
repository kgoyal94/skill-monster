# Privacy mode and employee privacy

For the person who has to answer "can this tool be used to watch employees?", for example a privacy or data protection officer, HR or legal, a union, or a works council (in Germany, § 87(1) No. 6 BetrVG).

**Short answer: in strict privacy mode, no Skill Monster record can tell you which person reported a wrong answer, and nothing counts or ranks individuals.**

## What Skill Monster stores about people

| Record | Standard mode | Strict mode |
|---|---|---|
| Correction (`.skill-monster/corrections/`) | The question, the answer excerpt and the fix, with passwords, keys, emails, phone numbers, amounts, counts and listed names removed. The reporter's team or role, as they typed it. Filing time to the second. | The same scrubbed text. Reporter shown only as "Colleague". Filing date only, no time. |
| Receipt token | A random token the reporter's own assistant keeps to collect the "your fix is live" receipt. No name. | Same. |
| Paid edition: the Slack or Teams app's private file (`.skill-monster/private/slack.json`, never committed) | Which Slack user gets which receipt, kept after delivery. | Deleted as soon as the receipt or decline note is delivered. |
| Curator decisions | The curator's name on each approval, decline and signed release. | Same. Curators sign releases as the accountable owner of the content. |
| Usage statistics | None per person. No telemetry. | None per person. No telemetry. |

The scrubbed text of a correction can still contain something that points at a person if they wrote it themselves (for example "as I told my manager yesterday"). Curators should decline corrections that are about people rather than about the content.

## Turning it on

Strict mode is part of the paid edition.

```yaml
# skill-monster.yaml
privacy:
  mode: strict
```

`skill-monster status` warns if strict mode is set but no paid licence is active.

## For a works council agreement

A typical agreement can state that:

1. Skill Monster is used to keep the content of AI skills correct, not to assess employees' performance or behaviour.
2. Strict privacy mode is on.
3. Corrections are reviewed by named curators for their content only.
4. No reports per person are created, and the records are not combined with other systems to identify reporters.
5. The records stay in the company's own repository or knowledge store. Nothing is sent to Skill Monster.

This page explains how the software behaves. It is not legal advice.
