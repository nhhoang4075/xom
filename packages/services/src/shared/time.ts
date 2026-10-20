/** Trả ngày mới bằng `d` cộng `s` giây. */
export const addSeconds = (d: Date, s: number) => new Date(d.getTime() + s * 1000);
