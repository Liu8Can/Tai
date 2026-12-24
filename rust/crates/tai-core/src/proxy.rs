//! The proxy set in Windows (设置 › 网络 › 代理), which ureq does not look at. Only a server that was typed in, no PAC
//! script.

/// None when none is switched on.
#[cfg(windows)]
pub fn windows() -> Option<ureq::Proxy> {
    use windows::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    const KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Internet Settings";
    let on = crate::autostart::reg_value(HKEY_CURRENT_USER, KEY, "ProxyEnable", RRF_RT_REG_DWORD).ok()??;
    if on.iter().all(|b| *b == 0) {
        return None;
    }
    ureq::Proxy::new(pick(&crate::autostart::user_text(KEY, "ProxyServer")?)?).ok()
}

#[cfg(not(windows))]
pub fn windows() -> Option<ureq::Proxy> {
    None
}

/// The one for https in `host:port` or `http=host:port;https=host:port`. That of http does too: it is asked to CONNECT.
#[cfg_attr(not(windows), allow(dead_code))]
fn pick(server: &str) -> Option<&str> {
    let some = |s: &&str| !s.is_empty();
    if !server.contains('=') {
        return server.split(';').map(str::trim).find(some);
    }
    let of = |name: &str| {
        let mut all = server.split(';').filter_map(|p| p.split_once('='));
        all.find(|(n, _)| n.trim().eq_ignore_ascii_case(name)).map(|(_, v)| v.trim()).filter(some)
    };
    of("https").or_else(|| of("http"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn both_ways_to_write_it() {
        for (server, want) in [
            ("127.0.0.1:7890", Some("127.0.0.1:7890")),
            (" http://127.0.0.1:7890 ", Some("http://127.0.0.1:7890")),
            ("http=127.0.0.1:10809;https=127.0.0.1:10810;socks=127.0.0.1:10808", Some("127.0.0.1:10810")),
            ("HTTP=proxy:80", Some("proxy:80")),
            ("ftp=a:1; https = b:2", Some("b:2")),
            ("socks=127.0.0.1:10808", None),
            ("https=", None),
            ("", None),
        ] {
            assert_eq!(pick(server), want, "{server}");
        }
        for ok in ["127.0.0.1:7890", "http://127.0.0.1:7890", "localhost:7890"] {
            let p = ureq::Proxy::new(ok).unwrap();
            assert_eq!((p.protocol(), p.port()), (ureq::ProxyProtocol::Http, 7890), "{ok}");
        }
    }
}
