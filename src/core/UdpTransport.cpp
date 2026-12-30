#include "UdpTransport.h"
#include "WinUtil.h"

#include <stdexcept>

namespace vdj {
namespace {
sockaddr_in loopback(std::uint16_t port) {
    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = htons(port);
    return addr;
}
} // namespace

UdpTransport::UdpTransport(std::uint16_t localPort) {
    WSADATA wsa{};
    if (const auto error = WSAStartup(MAKEWORD(2, 2), &wsa)) winError("WSAStartup", error);
    try {
        socket_ = WSASocketW(AF_INET, SOCK_DGRAM, IPPROTO_UDP, nullptr, 0, WSA_FLAG_NO_HANDLE_INHERIT);
        if (socket_ == INVALID_SOCKET) winError("WSASocketW", WSAGetLastError());
        const BOOL exclusive = TRUE;
        if (setsockopt(socket_, SOL_SOCKET, SO_EXCLUSIVEADDRUSE,
                       reinterpret_cast<const char*>(&exclusive), sizeof(exclusive)) == SOCKET_ERROR)
            winError("SO_EXCLUSIVEADDRUSE", WSAGetLastError());
        auto addr = loopback(localPort);
        if (bind(socket_, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) == SOCKET_ERROR)
            winError("bind 127.0.0.1", WSAGetLastError());
        int length = sizeof(addr);
        if (getsockname(socket_, reinterpret_cast<sockaddr*>(&addr), &length) == SOCKET_ERROR)
            winError("getsockname", WSAGetLastError());
        port_ = ntohs(addr.sin_port);
        u_long nonblocking = 1;
        if (ioctlsocket(socket_, FIONBIO, &nonblocking) == SOCKET_ERROR)
            winError("ioctlsocket", WSAGetLastError());
    } catch (...) {
        if (socket_ != INVALID_SOCKET) closesocket(socket_);
        WSACleanup();
        throw;
    }
}

UdpTransport::~UdpTransport() {
    closesocket(socket_);
    WSACleanup();
}

bool UdpTransport::send(std::uint16_t destination, std::string_view bytes) const noexcept {
    if (bytes.size() > 65507 || destination == 0) return false;
    const auto addr = loopback(destination);
    const auto len = static_cast<int>(bytes.size());
    return sendto(socket_, bytes.empty() ? "" : bytes.data(), len, 0,
                  reinterpret_cast<const sockaddr*>(&addr), sizeof(addr)) == len;
}

std::optional<std::string> UdpTransport::receive(unsigned timeoutMs, int limit) const {
    if (limit < 1 || limit > 65507) throw std::invalid_argument("UDP buffer size");
    fd_set readSet;
    FD_ZERO(&readSet);
    FD_SET(socket_, &readSet);
    timeval timeout{static_cast<long>(timeoutMs / 1000), static_cast<long>((timeoutMs % 1000) * 1000)};
    const int ready = select(0, &readSet, nullptr, nullptr, &timeout);
    if (ready == SOCKET_ERROR) winError("select", WSAGetLastError());
    if (ready == 0) return {};
    std::string packet(limit, '\0');
    sockaddr_in from{};
    int length = sizeof(from);
    const int size = recvfrom(socket_, packet.data(), limit, 0,
                              reinterpret_cast<sockaddr*>(&from), &length);
    if (size == SOCKET_ERROR) {
        const int err = WSAGetLastError();
        if (err == WSAEMSGSIZE || err == WSAEWOULDBLOCK || err == WSAECONNRESET) return {};
        winError("recvfrom", err);
    }
    if (from.sin_family != AF_INET || from.sin_addr.s_addr != htonl(INADDR_LOOPBACK)) return {};
    packet.resize(size);
    return packet;
}
} // namespace vdj
