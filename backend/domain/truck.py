"""Truck weights: the empty truck assumed for routing, and the heaviest load that stays legal."""

EMPTY_TRUCK_LB = 35_000  # tractor + empty 53-ft trailer
MAX_GROSS_LB = 80_000  # US federal gross weight limit
MAX_LOAD_LB = MAX_GROSS_LB - EMPTY_TRUCK_LB
