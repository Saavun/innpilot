# Workflows

## Reservation status

```mermaid
stateDiagram-v2
  [*] --> inquiry
  [*] --> confirmed
  inquiry --> tentative
  inquiry --> confirmed
  inquiry --> waitlisted
  waitlisted --> confirmed
  tentative --> confirmed
  confirmed --> checked_in
  confirmed --> cancelled
  confirmed --> no_show
  cancelled --> confirmed: reinstate if rooms remain
  no_show --> confirmed: reinstate if rooms remain
  checked_in --> checked_out
```

Tentative, confirmed and checked-in stays hold inventory. The database rejects any other transition.

## New booking

```mermaid
flowchart TD
  A[Dates and guests] --> B[Show available room types and nightly prices]
  B --> C[Find or create guest]
  C --> D[Confirm]
  D --> E{Rooms still free?}
  E -- yes --> F[Reservation and confirmation number]
  E -- no --> B
```

## Check-in

```mermaid
flowchart TD
  A[Find reservation] --> B[Verify guest] --> C[Assign room]
  C --> D{Vacant and clean?}
  D -- no --> E[Pick another room or manager override] --> F
  D -- yes --> F[Record deposit or payment] --> G[Check in: room occupied]
```

## Checkout

```mermaid
flowchart TD
  A[Open folio] --> B{Balance is zero?}
  B -- no --> C[Take payment or permitted override] --> B
  B -- yes --> D[Close folio] --> E[Room vacant and dirty] --> F[Housekeeping task]
```

## Night audit

```mermaid
flowchart TD
  A[Start audit for business date] --> B[Resolve arrivals not checked in]
  B --> C[Resolve departures not checked out]
  C --> D[Post room and tax, one idempotency key per stay night]
  D --> E[Reconcile payments] --> F[Daily report] --> G[Advance business date]
```

A retry reuses the same audit row and keys, so nothing posts twice. The date advances only at the end.

## Room status

```mermaid
stateDiagram-v2
  dirty --> cleaning
  cleaning --> clean
  clean --> inspected
  inspected --> dirty: guest checks out
  clean --> dirty: guest checks out
```

Occupancy changes only through check-in, checkout and room moves. Out of order is set by creating a block with a reason.
