import React, { useCallback, useEffect, useMemo, useRef } from 'react';

/** A finger is never completely still, smaller moves [px] do not count */
const MOVE_TOLERANCE = 5;

interface Press {
    type: 'mouse' | 'touch';
    x: number;
    y: number;
    moved: boolean;
}

/**
 * Calls the callback when the press is held for `ms` without moving. Once the pointer moves (e.g. dragging a slider),
 * the press is not considered long anymore, even if the pointer stops later.
 */
export function useLongPress(
    touchCallback?: (e: React.TouchEvent<HTMLDivElement>) => void,
    mouseCallback?: (e: React.MouseEvent<HTMLDivElement>) => void,
    ms = 300
) {
    const callbacks = useRef({ touchCallback, mouseCallback });
    useEffect(() => {
        callbacks.current = { touchCallback, mouseCallback };
    });

    const press = useRef<Press | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    const stopTimer = useCallback(() => clearTimeout(timer.current), []);
    useEffect(() => stopTimer, [stopTimer]);

    return useMemo(() => {
        function start(type: Press['type'], { clientX, clientY }: { clientX: number; clientY: number }, onLongPress: () => void) {
            stopTimer();
            press.current = { type, x: clientX, y: clientY, moved: false };
            timer.current = setTimeout(onLongPress, ms);
        }

        function move({ clientX, clientY }: { clientX: number; clientY: number }) {
            const current = press.current;
            if (!current || current.moved) return;
            if (Math.hypot(clientX - current.x, clientY - current.y) <= MOVE_TOLERANCE) return;

            current.moved = true;
            stopTimer();
        }

        function end() {
            stopTimer();
            press.current = null;
        }

        return {
            onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => {
                if (e.button === 0) start('mouse', e, () => callbacks.current.mouseCallback?.(e));
            },
            onMouseMove: (e: React.MouseEvent<HTMLDivElement>) => move(e),
            onMouseUp: end,
            onMouseLeave: end,
            onTouchStart: (e: React.TouchEvent<HTMLDivElement>) => {
                if (e.touches.length === 1) start('touch', e.touches[0], () => callbacks.current.touchCallback?.(e));
                else end();
            },
            onTouchMove: (e: React.TouchEvent<HTMLDivElement>) => move(e.touches[0]),
            onTouchEnd: end,
            onTouchCancel: end,
            /** Right click, but touch browsers fire it on their own long press as well */
            onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => {
                stopTimer();
                if (press.current?.type === 'touch' && press.current.moved) e.preventDefault();
                else callbacks.current.mouseCallback?.(e);
            },
        };
    }, [ms, stopTimer]);
}
