# Railway budget

The assessment uses the existing API and PostgreSQL volume until review ends. The restart reused the active build. It added no service, replica, database, volume or paid upgrade. No workspace limits changed.

## What could be verified

On 24 December 2026 both `railway usage --workspace rookieCoders` and `railway usage projects --project reliable-service-core` returned an access denial. Remaining credit, actual resource use and projected cost are unknown. Continued compute, storage and traffic can incur charges. There is no verified claim that credits will last through assessment.

An authorized workspace owner can check [Railway usage](https://docs.railway.com/projects/project-usage). Compare the projected bill with the available allowance, including other projects, and record the billing period. Flag a shortfall before expanding usage. Reassess hosting when review ends.

## Resource bounds

The installed pg pool defaults to ten connections per process. The application sets a four-second connection timeout and a ten-second statement timeout. Requests have a 32 KiB body limit. These bounds reduce exposure to excessive work but do not cap charges. The probe script runs on demand from the operator machine.
