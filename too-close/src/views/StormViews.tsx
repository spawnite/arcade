import { useFrame, useThree } from "@react-three/fiber";
import { useLoading, useSettings, useWorld, WarmCopies } from "@spawnite/engine";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    DirectionalLight,
    Group,
    HemisphereLight,
    Object3D,
    PCFSoftShadowMap,
    type PerspectiveCamera,
    type WebGPURenderer,
} from "three/webgpu";
import { setAir } from "./air";
import { stepChase } from "./camera/chase";
import { listenToMouse } from "./camera/look";
import { readDust, stepWatch } from "./camera/watch";
import { stepFinish } from "./camera/finish";
import { stepTopThree } from "./camera/topThree";
import { winnerStage } from "./camera/winner";
import { sight } from "./sight";
import { useWaitForSold, useWaitForTrucks } from "./load/matchTrucks";
import { useWaitForStage } from "./load/waitForStage";
import { stage } from "./stage";
import { gouges } from "./effects/gouge";
import { grains } from "./effects/grind";
import { skids } from "./effects/skid";
import { setThick, soil } from "./effects/soil";
import { softShadow } from "./car/softShadow";
import { forFilm } from "./film";
import { filmShadow } from "./filmShadow";
import { carsReady, createCars } from "./car/carsView";
import { makeWardrobe } from "./plainly";
import { setMirror } from "./car/mirror";
import { createLand } from "./land/landView";
import { stepCarEffects } from "./effects/carEffects";
import { stepTriumph } from "./effects/triumph";
import { puffs, setPuffShare, sparks } from "./effects/particles";
import { createDebris } from "./land/debris";
import { createProps } from "./land/propsView";
import { createClods } from "./land/dirt";
import { createGrass } from "./land/grassView";
import { paintScar } from "./land/scar";
import { paintTracks, setBareSheet } from "./land/tracks";
import { createCow } from "./storm/cow";
import { stepFire } from "./storm/fire";
import { stepRings } from "./storm/ring";
import { stepScan } from "./storm/scan";
import "./devPilot";
import { readIsDriving, shown, stepShown } from "./scene";
import { atmosphere } from "./sky";
import { arc, stepDaylight, stepLightning } from "./storm/lightning";
import { createChaseSound } from "./sound/chaseSound";
import { fieldsReady } from "./land/fieldMap";
import { leavesReady } from "./land/sprays";
import { noiseReady } from "./storm/noise";
import { setStormDetail, stormUniforms } from "./storm/atmosphere";
import { drawing } from "./level";
import { useLevel } from "./useLevel";
import { sunBox, sunWay } from "./sunBox";
import { stepWarm } from "./warm";
import { stepFlown } from "./storm/near";
import { mayBuildMany, storms } from "./storm/storms";
import { createStorm, setSoftness } from "./storm/stormView";
import { stepFootTear } from "./effects/footTear";
import { stepMeeting } from "./effects/meeting";

const passPictures = async (count: number) => {
    for (; count > 0; count--) await new Promise((resolve) => requestAnimationFrame(resolve));
};

function buildScene(isBare: boolean, onLate: (copies: Group) => void) {
    const root = new Group();
    const land = createLand(isBare);
    const cars = createCars(isBare, (meshes) => {
        wear(cars.object, isBare);
        const copies = new Group();
        for (const mesh of meshes) copies.add(Object.assign(mesh.clone(), { visible: true }));
        onLate(copies);
    });
    const grass = createGrass(isBare);
    const clods = isBare ? undefined : createClods();
    const debris = createDebris(isBare);
    const props = createProps(debris, isBare);
    const storm = createStorm(isBare);
    const cow = createCow(isBare);
    const sun = new DirectionalLight("#ffcb90", 4.6);
    sun.castShadow = !isBare;
    sun.shadow.mapSize.set(2048, 2048);
    const { camera } = sun.shadow;
    camera.left = camera.bottom = -sunBox.wide;
    camera.right = camera.top = sunBox.wide;
    camera.near = 1;
    camera.far = sunBox.far;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    //  A low sun's shadow has no hard rim.
    sun.shadow.radius = 4;
    (sun.shadow as unknown as { filterNode: unknown }).filterNode = forFilm(filmShadow, softShadow);
    sun.target = new Object3D();
    const sky = new HemisphereLight("#8a9ed0", "#3b3836", 2.9);
    root.add(props.object, ...debris.objects, puffs.mesh, sparks.mesh);
    stage.parts = { storm: [storm.object, cow.object], land: [land.object], grass: grass.objects, props: [props.object], cars: [cars.object], bits: [...debris.objects, puffs.mesh, sparks.mesh, ...(clods ? [clods.object] : [])] };
    stage.setTracks = setBareSheet;
    if (import.meta.env?.DEV)
        Object.assign(window, { costDev: { props: [props.object], debris: debris.objects, puffs: [puffs.mesh], sparks: [sparks.mesh], land: [land.object], grass: grass.objects, clods: clods ? [clods.object] : [], cars: [cars.object], storm: [storm.object], cow: [cow.object], sun, skips: { sky: false } } });
    root.add(land.object, ...grass.objects, ...(clods ? [clods.object] : []), cars.object, storm.object, cow.object, sun, sun.target, sky, arc);
    //  A few things are one for every level, and stand in the scene that shows.
    const homes = [puffs.mesh, sparks.mesh, arc, skids, soil, gouges, grains.mesh].map((one) => [one, one.parent] as const);
    const wear = makeWardrobe([sun, sky, arc]);
    const enter = () => {
        for (const [one, home] of homes) home?.add(one);
        wear(root, isBare);
    };
    //  A car's materials are made once its file is in.
    void carsReady.then(() => wear(cars.object, isBare));
    return { enter, debris, sky, root, land, grass, clods, props, cars, storm, cow, sun };
}

/** Everything the page draws of the chase, stepped once a frame in one
 *  order: the cars and the storm at one clock, the camera on them, then the
 *  sky's picture for that camera. */
export function StormViews() {
    const world = useWorld();
    const { gl, camera, size } = useThree();
    const drawn = useLevel();
    const { isBare } = drawn;
    //  Each kind of scene is kept once it was made, so going back to a level shows at once.
    const kept = useMemo(() => new Map<boolean, ReturnType<typeof buildScene>>(), []);
    //  Copies of each sold truck that came while the page played: they make its shaders off the picture.
    const [late, setLate] = useState<readonly Group[]>([]);
    const scene = useMemo(() => {
        const made = kept.get(isBare) ?? buildScene(isBare, (copies) => setLate((some) => [...some, copies]));
        kept.set(isBare, made);
        made.enter();
        return made;
    }, [kept, isBare]);
    useWaitForStage(() => ({ land: Promise.allSettled([leavesReady, noiseReady, fieldsReady]), trucks: carsReady }));
    useWaitForTrucks();
    const isPlaying = useLoading((loading) => loading.ready);
    const [hasPlayed, setPlayed] = useState(false);
    if (isPlaying && !hasPlayed) setPlayed(true);
    //  One that comes once the page plays holds nothing: its driver is seen in the free truck until it is whole.
    useWaitForSold(() => !hasPlayed && scene.cars.isFetching());
    useEffect(() => {
        setStormDetail(drawn.storm);
        drawing.isBare = drawn.isBare;
        atmosphere.setBare(drawn.isBare);
        setMirror(drawn.isBare);
        setAir(drawn.view);
        setPuffShare(drawn.isBare ? 0.4 : 1);
        setThick(drawn.thick);
        scene.grass.setShare(drawn.plants);
        scene.cars.setLevel(drawn.cars);
        scene.props.setLevel(drawn.whole, drawn.bits, drawn.view);
        scene.debris.setShare(drawn.bits);
        scene.land.setFine(drawn.hasFineGround);
        scene.clods?.setShare(drawn.clods);
        const { shadow } = scene.sun;
        if (shadow.mapSize.x === drawn.sunMap) return;
        shadow.mapSize.set(drawn.sunMap, drawn.sunMap);
        //  Three makes the map again at its new size.
        shadow.map?.setSize(drawn.sunMap, drawn.sunMap);
    }, [drawn, scene]);
    //  What draws a second storm is built once one may come: with all the rest behind a match's loading screen, or behind
    //  the dust as a match starts on this page (storms.ts). Until it is built a second storm is not drawn, and a round
    //  with one is drawn as ever.
    const [mayCome, setMayCome] = useState(storms.mayCome);
    const waited = useRef(0);
    const [veils, setVeils] = useState<Group>();
    useEffect(() => {
        storms.areReady = storms.hasFailed = false;
        setVeils(undefined);
        if (!mayCome) return;
        let isWanted = true;
        const copy = new Group();
        for (const one of scene.storm.readVeils()) copy.add(one.clone());
        for (const one of copy.children) one.visible = true;
        setVeils(copy);
        //  The veil's copies are built in the pictures after this one.
        Promise.all([atmosphere.buildMany(gl as unknown as WebGPURenderer), passPictures(4)]).then(
            () => {
                storms.areReady = isWanted;
            },
            (error: unknown) => {
                storms.hasFailed = true;
                console.error("The drawing of more than one storm was not built.", error);
            },
        );
        return () => {
            isWanted = false;
        };
    }, [scene, mayCome, gl]);
    const soundRef = useRef<ReturnType<typeof createChaseSound>>(undefined);
    useEffect(() => {
        void PCFSoftShadowMap;
        soundRef.current = createChaseSound();
        return () => {
            soundRef.current?.dispose();
            soundRef.current = undefined;
            for (const { land, cars } of kept.values()) [land, cars].forEach((each) => each.dispose());
            kept.clear();
        };
    }, [kept]);
    useEffect(() => listenToMouse(readIsDriving, () => ({ speed: useSettings.getState().mouseSensitivity, isInverted: useSettings.getState().invertLook })), []);
    useFrame((_, delta) => {
        const view = camera as PerspectiveCamera;
        sight.camera = view;
        //  In development, a second held still, for two pictures of it (tools/lookpair.mjs).
        if (import.meta.env?.DEV) (window as unknown as { eyeDev: unknown }).eyeDev = view.position;
        if (import.meta.env?.DEV && (window as unknown as { heldDev?: boolean }).heldDev) {
            stormUniforms.moved.value.set(0, 0);
            stormUniforms.turned.value = 0;
            atmosphere.draw(gl as unknown as WebGPURenderer, view);
            return;
        }
        //  Until a picture has shown the dust closed it stays the lobby's, where the trucks stood.
        if (stepWatch(world, Math.min(delta, 0.1)) && shown.frame > 0) {
            stormUniforms.moved.value.set(0, 0);
            stormUniforms.turned.value = 0;
            atmosphere.draw(gl as unknown as WebGPURenderer, view);
            return;
        }
        stepTopThree(world, Math.min(delta, 0.1));
        stepFinish(world, Math.min(delta, 0.1));
        stepShown(world, delta);
        if (storms.mayCome && !mayCome) {
            waited.current += shown.delta;
            if (mayBuildMany(hasPlayed, readDust().cover, waited.current)) setMayCome(true);
        }
        stage.place?.(world, gl);
        stepWarm(useLoading.getState().shadersCompiled);
        stepChase(view, shown.delta);
        paintScar(shown.plan, Math.max(0, shown.stormClock));
        scene.cars.update();
        scene.props.update();
        stepMeeting(scene.debris);
        stepFootTear(scene.debris);
        stepTriumph();
        stepCarEffects();
        soundRef.current?.step();
        stepFire();
        scene.storm.update(view);
        scene.cow.update(view.position);
        scene.land.update(view);
        //  Before the plants, which draw the tracks: a phone's sheet is moved to its lens first.
        paintTracks();
        scene.grass.update(view);
        scene.clods?.update(view);
        stepRings(view.position);
        stepFlown(view.position);
        stepScan();
        const { sun } = scene;
        //  The light falls where the picture is: at my truck, or at the winner's.
        const middle = (winnerStage.isUp ? undefined : shown.mine?.position) ?? view.position;
        stepLightning(scene.sky, 3.5 * stepDaylight(sun, scene.sky, middle));
        sun.target.position.copy(middle);
        sun.position.copy(middle).addScaledVector(sunWay, sunBox.from);
        const ratio = Math.min(gl.getPixelRatio(), drawn.skyRatio);
        atmosphere.setSize(size.width * ratio * drawn.sky, size.height * ratio * drawn.sky);
        setSoftness((ratio / gl.getPixelRatio()) * drawn.sky, drawn.isCoarse);
        if (!(window as unknown as { costDev?: { skips: { sky: boolean } } }).costDev?.skips.sky && !stage.isSkyOff) atmosphere.draw(gl as unknown as WebGPURenderer, view);
    });
    return (
        <>
            <primitive object={scene.root} />
            {late.map((copies) => (
                <WarmCopies key={copies.uuid} characterFade={false}>
                    <primitive object={copies} />
                </WarmCopies>
            ))}
            {veils && (
                <WarmCopies characterFade={false}>
                    <primitive object={veils} />
                </WarmCopies>
            )}
        </>
    );
}
