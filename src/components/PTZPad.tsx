import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PanTiltDirection } from '../onvif/onvifClient';

interface PTZPadProps {
  onMoveStart: (direction: PanTiltDirection) => void;
  onMoveEnd: () => void;
  disabled?: boolean;
}

const LAYOUT: Array<Array<{ direction: PanTiltDirection; label: string } | null>> = [
  [
    { direction: 'upleft', label: '↖' },
    { direction: 'up', label: '↑' },
    { direction: 'upright', label: '↗' },
  ],
  [
    { direction: 'left', label: '←' },
    null,
    { direction: 'right', label: '→' },
  ],
  [
    { direction: 'downleft', label: '↙' },
    { direction: 'down', label: '↓' },
    { direction: 'downright', label: '↘' },
  ],
];

export function PTZPad({ onMoveStart, onMoveEnd, disabled }: PTZPadProps) {
  return (
    <View style={styles.pad} pointerEvents={disabled ? 'none' : 'auto'}>
      {LAYOUT.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((cell, cellIndex) =>
            cell ? (
              <Pressable
                key={cell.direction}
                disabled={disabled}
                onPressIn={() => onMoveStart(cell.direction)}
                onPressOut={onMoveEnd}
                style={({ pressed }) => [
                  styles.button,
                  pressed && styles.buttonPressed,
                  disabled && styles.buttonDisabled,
                ]}
              >
                <Text style={styles.buttonText}>{cell.label}</Text>
              </Pressable>
            ) : (
              <View key={cellIndex} style={styles.centerSpacer} />
            )
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  pad: {
    alignSelf: 'center',
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  button: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  buttonPressed: {
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonText: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '600',
  },
  centerSpacer: {
    width: 56,
    height: 56,
  },
});
