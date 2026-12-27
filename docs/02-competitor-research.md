# Competitor research

Checked December 27, 2026, from public vendor pages and developer documentation. This is a first pass: no trials, demos or customer interviews yet. A feature not listed here means it was not checked, not that the product lacks it.

| Product | What the vendor documents publicly | Source |
| --- | --- | --- |
| Oracle OPERA Cloud | Reservations, rates, rooms, billing, housekeeping, profiles, group blocks. Large REST API set with published specifications; partner token requests are billable | [Product](https://www.oracle.com/hospitality/hotel-property-management/), [API guide](https://docs.oracle.com/en/industries/hospitality/integration-platform/ohipu/c_property_apis.htm), [Specs](https://github.com/oracle/hospitality-api-docs) |
| Mews | Cloud PMS with an open Connector API, demo environment, request limits and certification before production | [PMS](https://www.mews.com/en/property-management-system), [API](https://docs.mews.com/connector-api), [Certification](https://docs.mews.com/connector-api/your-journey/certification) |
| Cloudbeds | PMS with distribution, booking engine and marketing tools; partner program; API rate limits | [PMS](https://www.cloudbeds.com/property-management-system/), [Integration guide](https://developers.cloudbeds.com/docs/integration-guide), [Limits](https://developers.cloudbeds.com/docs/faq) |
| SiteMinder | Distribution. PMS integrations use pmsXchange and need a pilot property before going live | [PMS integration](https://developer.siteminder.com/get-started/integration-types/pms) |
| HotelKey | API for stays, folios, housekeeping and maintenance; reservations and inventory live in a separate central reservation system | [PMS API](https://hkpms-docs.hotelkeyapp.com/) |
| SkyTouch | Tape chart, room assignment tools, groups, housekeeping, automated night audit, partner interfaces | [PMS](https://skytouchtechnology.com/property-management-system/), [Interfaces](https://skytouchtechnology.com/availableinterfaces/) |
| Visual Matrix | Cloud PMS for independents: front desk, mobile housekeeping and maintenance, guided night audit, rate automation, upsells | [PMS](https://visualmatrix.com/pms/) |
| Stayntouch | Connect API with OAuth 2.0; sandbox access needs an NDA | [API](http://api-specs.stayntouch.com/v2/index.html) |

## Workflows that are table stakes

Tape chart calendar, fast check-in, mobile housekeeping status, guided night audit, rate plans and group handling appear across the products above.

## Integration limits

- **Booking.com:** its [connectivity portal](https://connect.booking.com/?lang=en) says it is pausing integrations with new connectivity providers. A property can connect through an existing channel manager.
- **Expedia:** connectivity goes through a partner process with a license agreement and PCI review ([Connectivity hub](https://developers.expediagroup.com/supply/lodging/)).
- **Channel manager route:** building to SiteMinder or a similar partner is more realistic than direct OTA links, and still needs approval and a pilot hotel.

## Possible openings (hypotheses to test with hotel staff)

1. A new employee can finish check-in and checkout with almost no training.
2. Plain explanations of why a number changed, using the hotel's own records.
3. Expense and payroll CSV imports that work without paid integrations.

## Accounting standard

[USALI 12th Revised Edition](https://usali.hftp.org/), effective January 1, 2026, adds an Energy, Water and Waste schedule, a payroll FTE view and other changes. Expense categories in InnPilot stay configurable. The standard itself is a paid publication and has not been reviewed line by line.
