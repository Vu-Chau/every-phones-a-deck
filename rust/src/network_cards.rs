// The addresses of this PC's network cards, such as "a1b2c3d4e5f6". A signal with such an address turns a PC on, when its
// BIOS and Windows allow that. Only cards that are on a network right now, and none that a program made up. They go to a
// paired phone only, and never into the log.
use crate::util::hex;
use windows::Win32::NetworkManagement::IpHelper::{GetAdaptersAddresses, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER, GAA_FLAG_SKIP_MULTICAST, IF_TYPE_SOFTWARE_LOOPBACK, IP_ADAPTER_ADDRESSES_LH};
use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
use windows::Win32::Networking::WinSock::AF_INET;

const MOST: usize = 4;
const MADE_UP: [&str; 4] = ["virtual", "vethernet", "vmware", "bluetooth"];

pub fn network_cards() -> Vec<String> {
    let mut cards: Vec<String> = vec![];
    unsafe {
        let mut length = 20_000u32;
        let mut space = vec![0u64; length as usize / 8 + 1];
        let first = space.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH;
        if GetAdaptersAddresses(AF_INET.0 as u32, GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER, None, Some(first), &mut length) != 0 {
            return cards;
        }
        let mut next = first as *const IP_ADAPTER_ADDRESSES_LH;
        while let Some(card) = next.as_ref() {
            let name = card.FriendlyName.to_string().unwrap_or_default().to_lowercase();
            let address = hex(&card.PhysicalAddress[..(card.PhysicalAddressLength as usize).min(8)]);
            let right = card.OperStatus == IfOperStatusUp && card.IfType != IF_TYPE_SOFTWARE_LOOPBACK && !card.FirstUnicastAddress.is_null();
            if right && address.len() == 12 && address.bytes().any(|c| c != b'0') && !MADE_UP.iter().any(|one| name.contains(one)) && !cards.contains(&address) {
                cards.push(address);
            }
            next = card.Next;
        }
    }
    cards.truncate(MOST);
    cards
}
