import Image from "next/image";

const WIDTH = 480;
const HEIGHT = 185;

export function Logo({ height = 40 }: { height?: number }) {
  const width = Math.round((WIDTH * height) / HEIGHT);
  return (
    <span className="flex items-center px-1 py-1">
      <Image
        src="/brand/logo/nova-claro.png"
        alt="Nova Work"
        width={width}
        height={height}
        priority
        className="shrink-0 object-contain"
      />
    </span>
  );
}
