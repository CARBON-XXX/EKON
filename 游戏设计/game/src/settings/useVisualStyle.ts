import { useSyncExternalStore } from 'react';
import { getActiveVisualStyle, subscribeVisualStyle, type VisualStyle } from './graphicsSettings';

/** The chosen style, for what lies outside the 3D table. Inside it: useTableVisualStyle in scene/tablePictures.tsx */
export const useVisualStyle = (): VisualStyle => useSyncExternalStore(subscribeVisualStyle, getActiveVisualStyle);
