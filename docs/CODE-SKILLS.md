# Skills that write code or config

Most skills answer questions. Some write things: SQL in another dialect, a config file, a migration step. Teams that run these skills in an agent pipeline (one subagent per file, a validator, a reviewer, a human merging the result) already have a correction loop. Every time a wrong translation slips through, someone adds a rule to the skill or a case to the validator, so the next file comes out right.

Skill Monster gives that loop an owner, a version number and a test that keeps each fix fixed:

| What the pipeline does by hand | What Skill Monster adds |
|---|---|
| A reviewer finds a wrong translation and edits the rules file | `correct` files it against the skill; the owner approves it with `approve` |
| The fix goes into the rules | The fix is a new signed version, with a changelog line that points at the correction |
| "The next config gets it right", hopefully | The failing input becomes a guard test, run on every model before every release |
| The validator runs inside the pipeline | The same validator runs as a guard-test check, so a rule change that breaks it can't ship |
| Known-good output from the old system | Golden files: the answer must match, ignoring whitespace |
| Subagents read whatever is in the folder today | Each run pins a released version, so a half-edited rules file never reaches a batch |

## Guard tests for code

A guard test can now grade the code in an answer instead of its wording.

```yaml
# skills/sql-migration/tests/test-07.yaml
id: test-07
question_file: inputs/step-3.legacy.sql   # the real input, kept next to the test
expect:
  extract: code                           # grade only the first ``` block of the answer
  golden: expected/step-3.sql             # known-good output, whitespace ignored
  check: parses                           # a program named in skill-monster.yaml
added_from: COR-014
```

- `question_file` loads the question from a file in the skill's `tests/` folder. Use it for long inputs. The file can't point outside that folder.
- `extract: code` grades the first fenced code block, so the model's explanation and the "Answered from" line don't count.
- `golden` compares against a known-good file in `tests/`, ignoring whitespace. A failure names the first place they differ.
- `check` runs a program you list in `skill-monster.yaml`. `include`, `exclude` and `rubric` still work and can be combined with all of these.

## Checks

```yaml
# skill-monster.yaml
checks:
  parses: ["python3", "checks/parses.py"]
  same-output: ["python3", "checks/compare.py", "{answer_file}", "{golden_file}"]
```

- The answer (or its code block, with `extract: code`) arrives on stdin. `{answer_file}` and `{golden_file}` are replaced with temporary files holding the answer and the test's golden file.
- Exit 0 passes. Anything else fails, and the last line the program printed becomes the reason on the works-on table.
- The program runs from the workspace folder with `SKILL_MONSTER_SKILL` and `SKILL_MONSTER_TEST_ID` set. It has two minutes.
- Only programs named under `checks:` can run. A test names a check; it can't carry a command. So a test file synced from a wiki or written by an agent can't start a program on your machine. The check-up blocks a release when a test names a check that isn't listed.

A parser check is the cheapest one to start with, for example with sqlglot:

```python
# checks/parses.py
import sys, sqlglot
try:
    sqlglot.parse(sys.stdin.read(), read="snowflake")
except sqlglot.errors.ParseError as e:
    print(str(e).splitlines()[0]); sys.exit(1)
```

## From a wrong translation to a guard test

The reviewer (a person or a reviewer subagent) files the mistake:

```bash
skill-monster correct sql-migration \
  --question "Translate step 3 of the refunds job" \
  --wrong "Kept IF(); the target dialect needs IFF()" \
  --rule "IF(c, a, b) becomes IFF(c, a, b)" --role "Data engineering"
```

The owner approves it with the input that went wrong as the test:

```bash
skill-monster approve COR-014 --section functions \
  --new "IF(c, a, b) becomes IFF(c, a, b)." \
  --test-file tests/inputs/step-3.legacy.sql --code --check parses
```

That changes the rule, saves the guard test, runs every test on every model, signs the next version and writes the receipt. Add `--golden expected/step-3.sql` when you have the known-good output (put the file in the skill's `tests/` folder first).

## In CI

`skill-monster test --junit guard-tests.xml` writes a JUnit report with one test case per guard test per model, which GitHub, GitLab and Jenkins show next to your other tests. The command exits 1 when any test fails. The pull-request workflow in `templates/skill-monster-pr.yml` uploads it.

Pin the version your pipeline reads: point subagents at the released files under `.skill-monster/releases/<skill>/<version>/` (or `skill-monster export`) rather than the working copy, and check them with `skill-monster verify`.
