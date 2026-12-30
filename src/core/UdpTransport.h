#pragma once

#include <winsock2.h>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>

namespace vdj {
// One bound, non-blocking IPv4 socket. All endpoints are fixed to loopback.
class UdpTransport {
public:
    explicit UdpTransport(std::uint16_t localPort = 0);
    ~UdpTransport();
    UdpTransport(const UdpTransport&) = delete;
    UdpTransport& operator=(const UdpTransport&) = delete;

    std::uint16_t port() const noexcept { return port_; }
    bool send(std::uint16_t destination, std::string_view bytes) const noexcept;
    std::optional<std::string> receive(unsigned timeoutMs = 100, int limit = 512) const;
private:
    SOCKET socket_ = INVALID_SOCKET;
    std::uint16_t port_ = 0;
};
} // namespace vdj
