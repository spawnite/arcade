import { SettingKind, SettingRow, SettingsTab, useCoarsePointer, useSettings } from "@spawnite/engine";

/** How fast the mouse turns the view, and which way up. The engine keeps both settings and views/camera/look.ts reads them,
 *  but it shows its own rows only for a camera of its own, and this game's is not one. */
export function LookRows() {
    const { mouseSensitivity, invertLook, changeSetting } = useSettings();
    //  A finger does not turn the view here.
    if (useCoarsePointer()) return null;
    return (
        <>
            <SettingRow
                kind={SettingKind.Slider}
                tab={SettingsTab.Controls}
                section="Mouse"
                label="Camera sensitivity"
                description="How fast the mouse turns the camera. 1 is the game's own speed, and 0.5 is half of it."
                min={0.05}
                max={3}
                step={0.05}
                value={mouseSensitivity}
                defaultValue={1}
                onChange={(value) => changeSetting("mouseSensitivity", value)}
            />
            <SettingRow
                kind={SettingKind.Toggle}
                tab={SettingsTab.Controls}
                section="Mouse"
                label="Invert vertical look"
                description="Pushing the mouse away tips the camera down instead of up."
                value={invertLook}
                defaultValue={false}
                onChange={(value) => changeSetting("invertLook", value)}
            />
        </>
    );
}
