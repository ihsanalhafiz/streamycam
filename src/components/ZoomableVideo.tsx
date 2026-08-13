import React, { useRef, useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, PanResponder, PanResponderGestureState, StyleSheet, View } from 'react-native';

interface Point {
  x: number;
  y: number;
}

interface ZoomableVideoProps {
  children: React.ReactNode;
  minScale?: number;
  maxScale?: number;
  style?: any;
}

function touchPoint(touch: { pageX: number; pageY: number }): Point {
  return { x: touch.pageX, y: touch.pageY };
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Wraps its children (the video view) with pinch-to-zoom and drag-to-pan.
 * This is a purely visual transform on the RN view tree - it doesn't ask the
 * native video player to zoom, so it works regardless of what the underlying
 * player component exposes.
 *
 * Implemented with the classic PanResponder API (no react-native-gesture-handler
 * / reanimated) to avoid adding more native modules to an already
 * native-module-heavy screen.
 */
export function ZoomableVideo({ children, minScale = 1, maxScale = 4, style }: ZoomableVideoProps) {
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const scale = useRef(minScale);
  const translate = useRef<Point>({ x: 0, y: 0 });
  const lastFocal = useRef<Point | null>(null);
  const lastDistance = useRef<number | null>(null);
  const [, bumpRenderCount] = useState(0);
  const rerender = () => bumpRenderCount((n) => n + 1);

  function clampTranslate(nextScale: number, t: Point): Point {
    const maxX = Math.max(0, (containerSize.width * (nextScale - 1)) / 2);
    const maxY = Math.max(0, (containerSize.height * (nextScale - 1)) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, t.x)),
      y: Math.min(maxY, Math.max(-maxY, t.y)),
    };
  }

  function reset() {
    scale.current = minScale;
    translate.current = { x: 0, y: 0 };
    rerender();
  }

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_evt: GestureResponderEvent, gesture: PanResponderGestureState) =>
        Math.abs(gesture.dx) > 2 || Math.abs(gesture.dy) > 2,
      onPanResponderGrant: (evt: GestureResponderEvent) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length === 2) {
          const a = touchPoint(touches[0]);
          const b = touchPoint(touches[1]);
          lastFocal.current = midpoint(a, b);
          lastDistance.current = distance(a, b);
        } else if (touches.length === 1) {
          lastFocal.current = touchPoint(touches[0]);
          lastDistance.current = null;
        }
      },
      onPanResponderMove: (evt: GestureResponderEvent) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length === 0) return;

        let focal: Point;
        if (touches.length >= 2) {
          const a = touchPoint(touches[0]);
          const b = touchPoint(touches[1]);
          focal = midpoint(a, b);
          const d = distance(a, b);
          if (lastDistance.current) {
            const nextScale = Math.min(maxScale, Math.max(minScale, scale.current * (d / lastDistance.current)));
            scale.current = nextScale;
          }
          lastDistance.current = d;
        } else {
          focal = touchPoint(touches[0]);
          lastDistance.current = null;
        }

        if (lastFocal.current && scale.current > minScale) {
          translate.current = clampTranslate(scale.current, {
            x: translate.current.x + (focal.x - lastFocal.current.x),
            y: translate.current.y + (focal.y - lastFocal.current.y),
          });
        }
        lastFocal.current = focal;
        rerender();
      },
      onPanResponderRelease: () => {
        lastFocal.current = null;
        lastDistance.current = null;
        if (scale.current <= minScale + 0.01) {
          reset();
        }
      },
      onPanResponderTerminate: () => {
        lastFocal.current = null;
        lastDistance.current = null;
      },
    })
  ).current;

  return (
    <View
      style={[styles.container, style]}
      onLayout={(e: LayoutChangeEvent) => setContainerSize(e.nativeEvent.layout)}
      {...panResponder.panHandlers}
    >
      <View
        style={[
          styles.content,
          {
            transform: [
              { translateX: translate.current.x },
              { translateY: translate.current.y },
              { scale: scale.current },
            ],
          },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { overflow: 'hidden' },
  content: { flex: 1 },
});
