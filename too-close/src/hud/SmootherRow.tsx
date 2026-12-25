import { QualityLevel, SettingKind, SettingRow, SettingsTab, useActiveQualityLevel, useCoarsePointer } from "@spawnite/engine";
import { useSmoother } from "../views/smoother";

const isProbe = () => new URLSearchParams(location.search).has("probe");

/** The phone's own row among the graphics: its plainest level has edges in steps, and a good phone
 *  has room for more. Nobody knows its cost on a real one yet, so only the speed test's link offers it,
 *  and a phone that has it on, to turn it off again. */
export function SmootherRow() {
    const [isSmooth, setSmooth] = useSmoother();
    const isTouch = useCoarsePointer();
    const active = useActiveQualityLevel();
    if (!isTouch || !(isSmooth || isProbe()) || active !== QualityLevel.Minimum) return null;
    return (
        <SettingRow
            kind={SettingKind.Toggle}
            tab={SettingsTab.Video}
            label="Smoother picture"
            description="Smooth edges and a finer storm. Turn it off if the game stutters or the phone gets hot."
            value={isSmooth}
            defaultValue={false}
            onChange={setSmooth}
        />
    );
}
