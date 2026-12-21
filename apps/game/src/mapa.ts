import { mapCanvas } from './ui/regionMap';
import { ROADS } from './world/region';
import { Track } from './world/track';

/** The region's map on a page of its own (`/mapa.html` in `pnpm dev`). */
mapCanvas(document.getElementById('map') as HTMLCanvasElement, new Track(ROADS));
