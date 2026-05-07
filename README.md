# FlyDrop: Markerless Navigation For Autonomous Drones

FlyDrop is a sophisticated drone mission control platform designed for autonomous navigation and mission planning. It features a dual-view interface combining a high-fidelity grid simulation with a real-world map for comprehensive mission monitoring.

## 🚀 Key Features

- **Autonomous A* Pathfinding**: Intelligent obstacle avoidance and trajectory optimization.
- **Closed-Loop Missions**: Automatic return-to-base (RTB) logic ensuring a complete 1-2-3-1 flight cycle.
- **Dual-View Dashboard**: Synchronized HTML5 Canvas simulation and Leaflet-based real-world mapping.
- **Dynamic Obstacle Avoidance**: Real-time evasion of dynamic hazards, including simulated bird interceptions.
- **Business Analytics**: Integrated tracking of mission metrics, battery consumption, and ESG impact.

## 🛠 Tech Stack

- **Frontend**: [React 19](https://react.dev/), [TypeScript](https://www.typescriptlang.org/)
- **Styling**: [Tailwind CSS 4](https://tailwindcss.com/)
- **Mapping**: [Leaflet](https://leafletjs.com/), [React Leaflet](https://react-leaflet.js.org/)
- **Build Tool**: [Vite](https://vitejs.dev/)
- **Icons**: [Lucide React](https://lucide.dev/)
- **Charts**: [Recharts](https://recharts.org/)

## 📂 Project Structure

```text
flydrop/
├── src/                # Source code
│   ├── assets/         # Static assets
│   ├── components/     # React components (Dashboard, Map, Simulation)
│   ├── context/        # State management (Fleet, Auth)
│   ├── logic/          # Core algorithms (A*, TSP, Pathfinding)
│   ├── services/       # External APIs and Utilities
│   └── workers/        # Web Workers for heavy path calculation
├── public/             # Public assets
├── Documents/          # Project documentation (Ignored by code)
├── package.json        # Project dependencies and scripts
└── vite.config.ts      # Vite configuration
```

## 🏁 Getting Started

1. **Clone the repository**:
   ```bash
   git clone https://github.com/your-username/flydrop.git
   cd flydrop
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Run the development server**:
   ```bash
   npm run dev
   ```

4. **Build for production**:
   ```bash
   npm run build
   ```

## 🛡 License

This project is licensed under the MIT License.
