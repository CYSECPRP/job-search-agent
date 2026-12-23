import { useEffect, useRef, type ReactNode } from "react";
import "../app/flight.css";

type Point = [number, number];

function paint(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return;
  context.setTransform(2, 0, 0, 2, 0, 0);
  let seed = 893;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const polygon = (color: string, points: Point[]) => {
    context.fillStyle = color;
    context.beginPath();
    for (const point of points) context.lineTo(...point);
    context.closePath();
    context.fill();
  };
  const sky = context.createLinearGradient(0, 0, 0, 158);
  sky.addColorStop(0, "#78d1da");
  sky.addColorStop(0.45, "#d4f3e6");
  sky.addColorStop(0.79, "#ffe4b0");
  sky.addColorStop(1, "#ffb077");
  context.fillStyle = sky;
  context.fillRect(0, 0, 1200, 180);
  for (let count = 0; count < 27; count++) {
    const across = 350 + noise() * 875;
    const top = noise() * 98;
    const size = 25 + noise() * 105;
    polygon("#fff9e976", [
      [across, top],
      [across + size * 0.6, top - 3],
      [across + size * 0.8, top - 2],
      [across + size, top],
    ]);
  }
  const ridge = (
    color: string,
    points: Point[],
    roughness: number,
    trees = 0,
  ) => {
    const profile: Point[] = [];
    for (let index = 1; index < points.length; index++) {
      const [left, start] = points[index - 1];
      const [right, end] = points[index];
      for (let across = left; across < right; across += 1) {
        const height =
          start +
          ((end - start) * (across - left)) / (right - left) +
          roughness *
            (noise() + Math.sin(across * 0.23) + 0.6 * Math.sin(across * 0.57));
        profile.push([across, height]);
        if (trees && noise() > 0.38) {
          const tree = (noise() + 0.1) * trees;
          const width = tree / 5;
          polygon(color, [
            [across - width, height + 2],
            [across, height - tree],
            [across + width, height + 2],
          ]);
        }
      }
    }
    polygon(color, [...profile, [1200, 181], [points[0][0], 181]]);
  };
  ridge(
    "#9fc8bb",
    [
      [220, 135],
      [540, 81],
      [627, 110],
      [660, 91],
      [682, 97],
      [714, 76],
      [775, 110],
      [809, 85],
      [834, 96],
      [879, 68],
      [950, 117],
      [1040, 68],
      [1120, 90],
      [1200, 62],
    ],
    1.8,
  );
  ridge(
    "#639e9d",
    [
      [305, 132],
      [530, 98],
      [591, 65],
      [663, 119],
      [744, 88],
      [777, 106],
      [803, 103],
      [847, 126],
      [935, 95],
      [961, 96],
      [1001, 60],
      [1049, 77],
      [1114, 24],
      [1136, 48],
      [1154, 45],
      [1200, 70],
    ],
    1.6,
  );
  polygon("#fcf1cb", [
    [1050, 76],
    [1114, 23],
    [1136, 48],
    [1154, 45],
    [1188, 65],
    [1149, 52],
    [1130, 62],
    [1113, 39],
    [1109, 62],
    [1098, 52],
    [1087, 64],
    [1083, 58],
  ]);
  polygon("#367879", [
    [1114, 23],
    [1136, 48],
    [1154, 45],
    [1132, 56],
    [1161, 78],
    [1114, 67],
    [1095, 109],
    [1110, 60],
    [1120, 56],
  ]);
  polygon("#fff0ca", [
    [961, 98],
    [1001, 59],
    [1040, 75],
    [1008, 68],
    [994, 81],
    [993, 74],
    [986, 85],
    [984, 81],
  ]);
  polygon("#438889", [
    [1001, 60],
    [1049, 77],
    [1026, 97],
    [989, 110],
    [1017, 83],
  ]);
  ridge(
    "#3e8d88",
    [
      [275, 140],
      [485, 106],
      [606, 118],
      [690, 86],
      [738, 115],
      [801, 119],
      [883, 148],
      [942, 121],
      [1035, 88],
      [1056, 98],
      [1137, 68],
      [1200, 96],
    ],
    1.4,
  );
  ridge(
    "#266f70",
    [
      [250, 160],
      [580, 125],
      [616, 105],
      [688, 130],
      [757, 129],
      [860, 158],
      [951, 139],
      [1036, 111],
      [1064, 112],
      [1156, 78],
      [1200, 60],
    ],
    0.7,
    4,
  );
  polygon("#90dbcb", [
    [657, 150],
    [1022, 150],
    [948, 181],
    [520, 181],
  ]);
  for (let count = 0; count < 120; count++) {
    context.fillStyle = noise() < 0.4 ? "#fff4b670" : "#27888f44";
    context.fillRect(
      595 + 428 * noise(),
      150 + 30 * noise(),
      26 * noise(),
      0.65,
    );
  }
  ridge(
    "#125253",
    [
      [220, 163],
      [508, 100],
      [592, 132],
      [661, 139],
      [730, 155],
      [800, 159],
      [846, 181],
      [918, 165],
      [1011, 141],
      [1084, 141],
      [1200, 82],
    ],
    0.7,
    7,
  );
  ridge(
    "#0d3b42",
    [
      [500, 180],
      [612, 156],
      [765, 182],
      [951, 180],
      [1039, 161],
      [1110, 145],
      [1200, 101],
    ],
    0.6,
    15,
  );
  const veil = context.createLinearGradient(320, 0, 790, 0);
  veil.addColorStop(0, "#e1f5ef");
  veil.addColorStop(0.34, "#e1f5efef");
  veil.addColorStop(1, "#e1f5ef00");
  context.fillStyle = veil;
  context.fillRect(0, 0, 1200, 180);
  const grain = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let offset = 0; offset < grain.data.length; offset += 4) {
    const value = (noise() - 0.5) * 12;
    for (let channel = 0; channel < 3; channel++)
      grain.data[offset + channel] += value;
  }
  context.putImageData(grain, 0, 0);
  context.beginPath();
  context.moveTo(508, 99);
  context.bezierCurveTo(596, 33, 712, 37, 733, 65);
  context.bezierCurveTo(755, 97, 689, 98, 706, 65);
  context.bezierCurveTo(727, 26, 832, 94, 914, 48);
  context.lineWidth = 1.8;
  context.setLineDash([5, 6]);
  context.strokeStyle = "#164740b0";
  context.stroke();
  polygon("#fffef0", [
    [876, 38],
    [981, 12],
    [910, 52],
  ]);
  polygon("#167662", [
    [910, 52],
    [981, 12],
    [914, 75],
  ]);
  polygon("#064c48", [
    [914, 75],
    [927, 49],
    [940, 55],
  ]);
  polygon("#f6fff4", [
    [922, 49],
    [981, 12],
    [955, 72],
  ]);
}

export function FlightBand({
  children,
  active = true,
}: {
  children: ReactNode;
  active?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (active && ref.current) paint(ref.current);
  }, [active]);
  if (!active) return children;
  return (
    <section className="flight-band">
      <canvas width={2400} height={360} ref={ref} aria-hidden="true" />
      <div className="flight-inner">{children}</div>
    </section>
  );
}
