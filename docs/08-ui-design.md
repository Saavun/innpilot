# Interface design

Calm, dense enough for desk work, keyboard friendly. Status is always shown with a label as well as a color.

## Navigation

Overview, Reservations, Front Desk, Rooms, Housekeeping, Guests, Billing, Night Audit, Maintenance, Reports, Revenue, Profit Intelligence, Employees, Integrations, Settings. A user sees only what their role allows, and unbuilt modules stay hidden.

## Front desk home

```
+--------------------------------------------------------------------+
| Demo Inn        Business date Mon Mar 1     [Search]  [+ Walk-in]  |
+-------------+-------------+-------------+--------------------------+
| Arrivals 12 | Departs 9   | In house 41 | Free tonight 14          |
+-------------+-------------+-------------+--------------------------+
| Arrivals                               | Needs attention           |
| Guest      Type  Nights Room  [Check in]| - Room 204 not clean     |
|                                        | - 2 unpaid balances       |
| Departures                             |                           |
| Guest      Room  Balance    [Check out]| Rooms: clean 30 dirty 11  |
+----------------------------------------+---------------------------+
```

## Reservation calendar

```
          Mon 1   Tue 2   Wed 3   Thu 4   Fri 5
101 SK   [== Guest A ======]      [== Guest C ==
102 SK           [== Guest B ==============]
103 DQ   [OUT OF ORDER  ]
Free SK    3       2       4       1       0
```

Click an empty cell to book. Drag to move; the server re-checks every rule and the block snaps back with a reason if it fails.

## Rooms

Grid by floor. Each tile shows number, type, occupancy, cleanliness and next arrival. Filters for dirty, inspected and out of order. Phone view for housekeepers shows only their assigned rooms with large Start and Done buttons.
