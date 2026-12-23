// Count crossings for one generation. Run scripts/build-crossings.sh to rebuild.
// The host supplies pairs sorted by top endpoint, then by bottom endpoint.
// Equal endpoints never cross. No allocator, imports or browser APIs.
#![no_std]
use core::panic::PanicInfo;

#[panic_handler]
fn panic(_: &PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

const CAP: usize = 16384;
#[no_mangle]
pub static mut VALUES: [u32; CAP * 2] = [0; CAP * 2];

#[no_mangle]
pub extern "C" fn inversions(n: usize) -> u32 {
    if n > CAP {
        return u32::MAX;
    }
    // Each module instance is synchronous and has no imports or reentrant calls.
    let data = unsafe { &mut *(&raw mut VALUES) };
    let mut count = 0;
    let mut width = 1;
    let mut src = 0;
    while width < n {
        let dst = CAP - src;
        let mut start = 0;
        while start < n {
            let mid = (start + width).min(n);
            let end = (mid + width).min(n);
            let (mut l, mut r) = (start, mid);
            for out in start..end {
                if r == end || (l < mid && data[src + l] <= data[src + r]) {
                    data[dst + out] = data[src + l];
                    l += 1;
                } else {
                    data[dst + out] = data[src + r];
                    r += 1;
                    count += (mid - l) as u32;
                }
            }
            start = end;
        }
        width *= 2;
        src = dst;
    }
    count
}
