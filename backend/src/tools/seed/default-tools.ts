export interface SeedToolItem {
  name: string;
  category: string;
  dailyRate: number;
  description: string;
}

export const DEFAULT_TOOLS: SeedToolItem[] = [
  {
    name: 'Hammer Drill',
    category: 'Drilling',
    dailyRate: 250,
    description: 'Heavy-duty impact hammer drill for concrete and masonry',
  },
  {
    name: 'Rotary Hammer (SDS Plus)',
    category: 'Drilling',
    dailyRate: 350,
    description: 'SDS-Plus rotary hammer for heavy anchor drilling and chiseling',
  },
  {
    name: 'Angle Grinder 4-inch',
    category: 'Grinding',
    dailyRate: 150,
    description: 'Compact 4-inch angle grinder for metal cutting and polishing',
  },
  {
    name: 'Angle Grinder 7-inch',
    category: 'Grinding',
    dailyRate: 220,
    description: 'Heavy 7-inch industrial grinder for steel and fabrication work',
  },
  {
    name: 'Marble Cutter',
    category: 'Cutting',
    dailyRate: 200,
    description: 'High-RPM wet/dry cutter for marble, granite, and ceramic tiles',
  },
  {
    name: 'Chop Saw (Cut-Off Machine)',
    category: 'Cutting',
    dailyRate: 300,
    description: '14-inch metal cut-off saw for steel rods, pipes, and channels',
  },
  {
    name: 'Circular Wood Saw',
    category: 'Woodworking',
    dailyRate: 220,
    description: '7-inch circular saw for plywood, timber, and shuttering work',
  },
  {
    name: 'Electric Jig Saw',
    category: 'Woodworking',
    dailyRate: 180,
    description: 'Variable-speed jigsaw for curved wood and sheet metal cuts',
  },
  {
    name: 'Arc Welding Machine 200A',
    category: 'Welding',
    dailyRate: 400,
    description: 'Single-phase 200A portable welding machine with cables',
  },
  {
    name: 'Inverter Welding Machine 300A',
    category: 'Welding',
    dailyRate: 500,
    description: 'IGBT 300A heavy-duty welding unit for structural fabrication',
  },
  {
    name: 'Concrete Vibrator',
    category: 'Concrete',
    dailyRate: 350,
    description: 'Concrete needle vibrator with flexible shaft for slab pouring',
  },
  {
    name: 'Demolition Breaker 11kg',
    category: 'Demolition',
    dailyRate: 600,
    description: '11kg electric demolition hammer for wall and floor breaking',
  },
  {
    name: 'Demolition Breaker 16kg',
    category: 'Demolition',
    dailyRate: 800,
    description: '16kg heavy-duty concrete breaker with flat and point chisels',
  },
  {
    name: 'Air Compressor 50L',
    category: 'Pneumatic',
    dailyRate: 450,
    description: '50-liter portable air compressor for spray painting and pneumatic tools',
  },
  {
    name: 'High Pressure Washer',
    category: 'Cleaning',
    dailyRate: 350,
    description: 'Electric high-pressure water jet washer for site and equipment cleaning',
  },
  {
    name: 'Core Cutting Machine',
    category: 'Drilling',
    dailyRate: 750,
    description: 'Diamond core drill rig for RCC slab and wall pipe openings',
  },
  {
    name: 'Bench Pillar Drill',
    category: 'Drilling',
    dailyRate: 300,
    description: 'Precision bench-mounted drill press for metal fabrication',
  },
  {
    name: 'Electric Wood Planer',
    category: 'Woodworking',
    dailyRate: 180,
    description: '82mm electric planer for doors, frames, and carpentry finishing',
  },
  {
    name: 'Industrial Heat Gun',
    category: 'Heating',
    dailyRate: 120,
    description: 'Dual-temperature hot air gun for shrinking, bending, and stripping',
  },
  {
    name: 'Manual Tile Cutter 24-inch',
    category: 'Cutting',
    dailyRate: 200,
    description: '24-inch heavy rail tile cutter for vitrified and floor tiles',
  },
];
