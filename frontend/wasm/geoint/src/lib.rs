#![no_std]

/// Computes a compact 64-bit difference hash for a 9x8 RGBA image.
/// This is a reproducible visual fingerprint, not a location or identity classifier.
#[no_mangle]
pub extern "C" fn visual_hash(ptr: *const u8, len: usize, width: usize, height: usize) -> u64 {
    if ptr.is_null() || width != 9 || height != 8 || len < width * height * 4 {
        return 0;
    }
    let pixels = unsafe { core::slice::from_raw_parts(ptr, width * height * 4) };
    let mut hash: u64 = 0;
    let mut bit: u32 = 0;
    let mut y = 0;
    while y < 8 {
        let mut x = 0;
        while x < 8 {
            let a = y * width + x;
            let b = a + 1;
            let la = luminance(pixels, a);
            let lb = luminance(pixels, b);
            if la > lb { hash |= 1u64 << bit; }
            bit += 1;
            x += 1;
        }
        y += 1;
    }
    hash
}

#[inline]
fn luminance(data: &[u8], pixel: usize) -> u16 {
    let i = pixel * 4;
    // Integer approximation of Rec. 601 luma.
    (77u16 * data[i] as u16 + 150u16 * data[i + 1] as u16 + 29u16 * data[i + 2] as u16) >> 8
}

#[panic_handler]
fn panic(_info: &core::panic::PanicInfo) -> ! {
    loop {}
}
