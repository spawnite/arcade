"""The cow, lying across the bed and looking back at whoever follows."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import gear, cow
at = (0.0, .985, 1.52)
def top():
    b = cow.rest()
    for p in b.p: p *= 1.1
    return b

if __name__ == "__main__":
    #  Whole, and light for the plainest level: farm-top.bin and farm-top-far.bin. And what a fall throws besides her.
    import os; from parts import *; import kit; here = os.path.dirname(os.path.abspath(__file__))
    for name, light in (("farm-top", 1.0), ("farm-top-far", .16)):
        gear.light[0], kit.detail[0] = light, 1.0 if light == 1 else .3; made = top(); made.join(); floor_ = Bag(); rbox(floor_, (1.5, .02, 1.2), (0, -.03, 0), dull, .002); shade([made, floor_], .45); write(f"{here}/{name}.bin", {"gear": made}, {})
    kit.detail[0] = .4; from farm import plank, galvanized; pieces = {}
    b = Bag(); bale(b, (.56, .3, .4), (0, 0, 0), None, 3); pieces["straw"] = b
    b = Bag(); rbox(b, (.024, .118, 1.1), (0, 0, 0), plank[0], .006); pieces["plank"] = b
    b = Bag(); lathe(b, [(-.2, .001), (-.2, .105), (.04, .115), (.07, .108), (.13, .068), (.185, .082), (.2, .001)], galvanized, 12, "y"); pieces["can"] = b
    for b in pieces.values(): b.join()
    write(f"{here}/farm-throw.bin", pieces, {})
