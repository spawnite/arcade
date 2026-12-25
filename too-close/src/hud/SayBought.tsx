import { Button, useProducts, useWorld, useWorldRead } from "@spawnite/engine";
import { ProductOwnership, type World } from "@spawnite/engine/core";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { dropRepeat } from "../car/chooseBody";
import { shells, trucks, whole, type Shell } from "../products";
import { readEntry } from "../round/entry";
import { shown } from "../views/scene";
import { findShop } from "./ShopWay";
import "./sayBought.css";

/** Seconds the line stands over a round. */
const stands = 6;
/** Seconds after which it counts as read, here in the lobby or in the shop. */
const readIn = 3;

const readIsLobby = (world: World) => !!readEntry(world);

/** The truck that was bought, until its buyer has read of it. */
const useTold = create<{ told?: { key: Shell } }>(() => ({}));
const setTold = (told?: { key: Shell }) => useTold.setState({ told });

/** One that Plus lends goes with Plus, so it is never called the player's own. */
const sayHad = (key: Shell, by: ProductOwnership | null) => `The ${trucks[key].name} is ${by === ProductOwnership.Subscription ? "included with your Spawnite Plus" : "yours"}`;

/** Says that a truck became this player's while no shop was open to say so: a round closes the shop, and the platform's
 *  own sheet stays up over that round until the buyer answers it. */
export function SayBought() {
    const { isReady, owns, ownership, equipped } = useProducts();
    const isLobby = useWorldRead(readIsLobby);
    const owned = isReady ? shells.filter(owns).join() : undefined;
    const had = useRef<string>(undefined);
    const inShop = useRef<{ key: Shell; at: number }>(undefined);
    const told = useTold((state) => state.told);
    const [isOver, setOver] = useState(false);
    useEffect(() => () => setTold(), []);
    useEffect(() => {
        const before = had.current?.split(",");
        had.current = owned ?? had.current;
        const key = before && owned && shells.find((each) => owned.split(",").includes(each) && !before.includes(each));
        if (!key) return;
        if (findShop()) inShop.current = { key, at: Date.now() };
        else setTold({ key });
    }, [owned]);
    const isRead = useRef(false);
    useEffect(() => {
        if (isLobby || !inShop.current) return;
        //  The round closed the shop as it began to say it.
        if (Date.now() - inShop.current.at < readIn * 1000) setTold({ key: inShop.current.key });
        inShop.current = undefined;
    }, [isLobby]);
    useEffect(() => {
        setOver(false);
        if (!isLobby && isRead.current) setTold();
        isRead.current = false;
        const timer = setTimeout(() => (isLobby ? (isRead.current = true) : setOver(true)), (isLobby ? readIn : stands) * 1000);
        return () => clearTimeout(timer);
    }, [told, isLobby]);
    if (!told || !owns(told.key) || isLobby || isOver) return null;
    return (
        <p className="bought" role="status">
            {sayHad(told.key, ownership(told.key))}
            {equipped(whole) === told.key ? null : <small>Equip it in the lobby</small>}
        </p>
    );
}

const readComing = () => shells.find((key) => key === shown.coming) ?? null;

/** The same in the lobby, beside the own truck, with the way to put it on. Then that it is on its way: a truck this page
 *  never drew takes some seconds, in which its driver still stands in the free one. */
export function OfferBought() {
    const told = useTold((state) => state.told);
    const coming = useWorldRead(readComing);
    if (coming) return <Coming truck={coming} />;
    return told ? <Offer told={told} /> : null;
}

function Coming({ truck }: { truck: Shell }) {
    const { owns, ownership } = useProducts();
    const told = useTold((state) => state.told);
    //  Worn, so it is not offered again, whichever comes after it.
    useEffect(() => {
        if (told?.key === truck) setTold();
    }, [told, truck]);
    if (!owns(truck)) return null;
    return (
        <p className="bought is-lobby" role="status">
            {sayHad(truck, ownership(truck))} <span>On its way…</span>
        </p>
    );
}

function Offer({ told }: { told: { key: Shell } }) {
    const world = useWorld();
    const { owns, ownership, equipped, equip } = useProducts();
    const [isAsked, setAsked] = useState(false);
    const isWorn = equipped(whole) === told.key;
    useEffect(() => {
        if (isWorn) setTold();
    }, [isWorn]);
    if (!owns(told.key) || isWorn) return null;
    const press = async () => {
        dropRepeat(world);
        setAsked(true);
        await equip(told.key).catch(() => undefined);
        setAsked(false);
    };
    return (
        <p className="bought is-lobby" role="status">
            {sayHad(told.key, ownership(told.key))} {isAsked ? <span>Equipping…</span> : <Button onPress={() => void press()}>Equip</Button>}
        </p>
    );
}
