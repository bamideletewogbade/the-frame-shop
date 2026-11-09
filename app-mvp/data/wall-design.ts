import type { QuoteItem } from './admin-store';

export type WallOption = {
  id: string;
  label: string;
  imageId: string;
  specification: string;
  items: QuoteItem[];
};

export type WallDesign = {
  wallImageId: string;
  budget: string;
  measurements: string;
  measurementsConfirmed: boolean;
  options: WallOption[];
  selectedOptionId: string | null;
  changeRequest: string;
};

export const emptyWallDesign = (): WallDesign => ({
  wallImageId: '', budget: '', measurements: '', measurementsConfirmed: false,
  options: [], selectedOptionId: null, changeRequest: '',
});

export function designImageIds(design: WallDesign | null): string[] {
  return design ? [design.wallImageId, ...design.options.map((option) => option.imageId)].filter(Boolean) : [];
}
