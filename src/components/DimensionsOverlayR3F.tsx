import { Text } from '@react-three/drei';

interface DimensionsOverlayR3FProps {
  /** Largura ao longo de X */
  dimX: number;
  /** Altura ao longo de Y */
  dimY: number;
  /** Espessura ao longo de Z */
  dimZ: number;
}

/**
 * Barras e rótulos de medida junto à peça, no mesmo estilo do Chaveiro,
 * para cenas R3F centradas na origem (X=largura, Y=altura, Z=espessura).
 */
export function DimensionsOverlayR3F({ dimX, dimY, dimZ }: DimensionsOverlayR3FProps) {
  const color = '#632CE5';
  const halfX = dimX / 2;
  const halfY = dimY / 2;
  const fmt = (value: number) => {
    const text = value.toFixed(1);
    return text.endsWith('.0') ? text.slice(0, -2) : text;
  };

  return (
    <group>
      {/* Largura (X) — acima da peça */}
      <mesh position={[0, halfY + 3.5, 0]}>
        <boxGeometry args={[dimX, 0.5, 0.5]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <Text
        position={[0, halfY + 7.5, 0]}
        fontSize={4}
        color={color}
        anchorX="center"
        anchorY="middle"
      >
        {`${fmt(dimX)} mm`}
      </Text>

      {/* Altura (Y) — à direita da peça */}
      <mesh position={[halfX + 3.5, 0, 0]}>
        <boxGeometry args={[0.5, dimY, 0.5]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <Text
        position={[halfX + 7.5, 0, 0]}
        fontSize={4}
        color={color}
        anchorX="center"
        anchorY="middle"
      >
        {`${fmt(dimY)} mm`}
      </Text>

      {/* Espessura (Z) — à esquerda da peça */}
      <mesh position={[-halfX - 3.5, 0, 0]}>
        <boxGeometry args={[0.5, 0.5, dimZ]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <Text
        position={[-halfX - 7.5, 0, 0]}
        fontSize={4}
        color={color}
        anchorX="center"
        anchorY="middle"
      >
        {`${fmt(dimZ)} mm`}
      </Text>
    </group>
  );
}
