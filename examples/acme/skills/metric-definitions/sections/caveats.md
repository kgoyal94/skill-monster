# Known data caveats

- Daily cutoffs use UTC.
- Internal and test accounts: Exclude workspaces where is_internal = true or the domain is acme.com.
- Never query: 
  - ANALYTICS.SANDBOX
  - tables ending in _backup
  - anything in the DEV database
