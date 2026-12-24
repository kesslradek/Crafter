# TickBox

A box to tick by hand on paper, one per row of a cut list: a row is one set-up, and its pieces are cut together against one stop. It is 20 × 20 with a 1.5px `ink` stroke, drawn by `Crafter.mark('tick')`. An incomplete row's box is crossed out (`tick-crossed`): it cannot be ticked, so the row is not cut from that print.

You provide one box per row (`cr-tick`) and a label for it ("Box to tick when cut").

- Do cross out the box of every row with a missing value.
- Don't use a tick box on screen. On screen it is a checkbox.
