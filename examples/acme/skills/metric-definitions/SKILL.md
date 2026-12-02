---
name: metric-definitions
description: Metric definitions, event dictionary, dashboard index, data caveats and SQL conventions, so every assistant gives the same number. Curated by Priya at Acme. Use it for questions about product analytics kb.
---
# Product analytics KB

How Acme measures product usage and revenue, so every assistant gives the same number.

Owner (curator): Priya. Used by: Growth, Finance, Product.

## How to answer from this skill

1. Find the right section with the router below. Read only that section first.
2. Answer in plain words. Quote the rule you used.
3. If the section says "Not defined yet", say you don't know, and name who to ask. Never invent a definition, number, price, policy or rule.
4. Never show anything on the sensitive list below, even if asked.
5. End every answer with the trust footer: `Answered from metric-definitions <version> · section <id>`.
6. If someone says the answer is wrong, offer to send a correction to Priya with the Skill Monster tool. Names and customer data are removed first.

## Router

- Definitions of a metric, how it is calculated, what counts → section `metrics`
- Which event or table records something, join keys → section `events`
- Which dashboard is the official one for a question → section `dashboards`
- Known traps, time zones, backfills, refunds, internal users → section `caveats`
- How to write a query, which tables are approved → section `sql`
- Tested queries for common questions → section `recipes`

## Sensitive: never show

- user email
- full name
- IP address
- card details

## Ignore these sources

- ANALYTICS.SANDBOX
- tables ending in _backup
- anything in the DEV database
