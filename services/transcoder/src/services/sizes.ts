const SIZES = [2160, 1440, 1080, 720, 480, 360, 240, 144];

/** The sizes to make of a video: none larger than the video itself, or than the visitor wants to keep */
export const sizesFor = (height: number, highest: number | null = null) => SIZES.filter(size => size <= Math.min(height, highest ?? Infinity));
