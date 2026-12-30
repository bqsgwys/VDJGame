#include "Test.h"
#include "core/Config.h"
#include "core/JsonEscape.h"
#include "core/Logger.h"
#include "core/Protocol.h"
#include "core/UdpTransport.h"

#include <limits>

using namespace test;
using namespace std::chrono_literals;

void config() {
    TempDir dir;
    const auto ini = dir.path / "VdjGameBridge.ini";
    auto defaults = Config::load(dir.path);
    CHECK(!defaults.warnings.empty());
    CHECK(defaults.backend.exePath == dir.path / L"backend\\game_server.exe");
    CHECK(defaults.backend.shutdownGraceMs == 1500);
    CHECK(defaults.logging.directory.is_absolute());
    CHECK(defaults.bridge.pushPort == 19527 && defaults.bridge.cmdPort == 19528);
    CHECK(defaults.bridge.deck == "master" && defaults.bridge.reverse);
    CHECK(!defaults.bridge.autoSpout);
    CHECK(wide(utf8(dir.path.native())) == dir.path.native());

    write(ini, "\xef\xbb\xbf; UTF-8\r\n[BACKEND]\r\n enabled = 0 \r\n"
               "exe_path=后端 目录\\游戏.exe\nargs=--name \"歌 🎧\" --x=a;b\n"
               "workdir=D:\\日本語 Path\nhide_window=0\nauto_restart=0\nshutdown_grace_ms=0\n"
               "[bridge]\ndeck_target=2\npoll_interval_ms=50\nheartbeat_ms=750\n"
               "udp_push_port=20000\nenable_reverse_cmd=0\nudp_cmd_port=65535\n"
               "[logging]\nenabled=0\nlog_dir=日志\n");
    auto c = Config::load(dir.path);
    CHECK(c.warnings.empty());
    CHECK(!c.backend.enabled && !c.backend.hideWindow && !c.backend.autoRestart);
    CHECK(c.backend.exePath == dir.path / L"后端 目录\\游戏.exe");
    CHECK(c.backend.workdir == LR"(D:\日本語 Path)");
    CHECK(c.backend.args == L"--name \"歌 🎧\" --x=a;b" && c.backend.shutdownGraceMs == 0);
    CHECK(c.bridge.deck == "2" && c.bridge.pollIntervalMs == 50 && c.bridge.heartbeatMs == 750);
    CHECK(c.bridge.pushPort == 20000 && c.bridge.cmdPort == 65535 && !c.bridge.reverse);
    CHECK(!c.logging.enabled && c.logging.directory == dir.path / L"日志");

    const auto unchanged = read(ini);
    auto edited = Config::read(dir.path);
    CHECK(edited.set("backend.args", "--title=\"本机 🐰\""));
    CHECK(edited.set("bridge.deck_target", "1"));
    CHECK(edited.set("bridge.spout_autostart", "1"));
    CHECK(!edited.set("bridge.spout_autostart", "2"));
    CHECK(!edited.set("backend.args", "bad\n[logging]"));
    CHECK(!edited.set("bridge.udp_cmd_port", "123abc"));
    {
        IniUpdate update(dir.path, edited);
        CHECK(Config::read(dir.path).ini() == edited.ini());
        CHECK(Config::read(dir.path).bridge.autoSpout);
        CHECK(Config::read(dir.path).backend.exePath == L"后端 目录\\游戏.exe");
    }
    CHECK(read(ini) == unchanged);
    {
        IniUpdate update(dir.path, edited);
        update.commit();
    }
    CHECK(read(ini) == edited.ini());
    CHECK(Config::load(dir.path).backend.args == L"--title=\"本机 🐰\"");

    write(ini, "[bridge]\ndeck_target=1 & play\npoll_interval_ms=0\nheartbeat_ms=-2\n"
               "udp_push_host=192.168.1.1\nudp_push_port=65536\nudp_cmd_port=19527\n");
    c = Config::load(dir.path);
    CHECK(c.warnings.size() == 6 && c.bridge.deck == "master" && !c.bridge.reverse);
    CHECK(c.bridge.pushHost == "127.0.0.1" && c.bridge.pushPort == 19527);
    CHECK(c.bridge.pollIntervalMs == 200 && c.bridge.heartbeatMs == 1000);
    write(ini, "[bridge]\ndeck_target=2\n;\xff");
    CHECK(Config::load(dir.path).bridge.deck == "master");
    fs::remove(ini);
    { IniUpdate update(dir.path, edited); }
    CHECK(!fs::exists(ini));
}

void json() {
    CHECK(jsonString("ラビットホール 🎧 中文 \"\\\b\f\n\r\t\x01") ==
          R"("ラビットホール 🎧 中文 \"\\\b\f\n\r\t\u0001")");
    CHECK(jsonString(std::string("a\0b", 3)) == R"("a\u0000b")");
    CHECK(jsonString(R"(D:\Music\曲.mp3)") == R"("D:\\Music\\曲.mp3")");
    CHECK(!validUtf8("\xc0\x80") && !validUtf8("\xed\xa0\x80") && !validUtf8("\xf0\x9f"));
    bool rejected = false;
    try { jsonString("\xff"); } catch (const std::invalid_argument&) { rejected = true; }
    CHECK(rejected);
    auto state = decodeState(R"(歌🎧|||DECO*27|||165.00|||01:02|||01:58|||D:\Music\歌.mp3)",
                             "master", 1, 0.342);
    CHECK(state);
    CHECK(state->json(1735531200000) ==
        R"({"type":"track_state","ts_ms":1735531200000,"deck":"master","playing":true,"position":0.342,"title":"歌🎧","artist":"DECO*27","bpm":"165.00","elapsed":"01:02","remain":"01:58","filepath":"D:\\Music\\歌.mp3"})");
    CHECK(!decodeState("bad|||packet", "1", 0, 0));
    CHECK(!decodeState("a|||b|||c|||d|||e|||f|||g", "1", 0, 0));
    CHECK(!decodeState("|||||||||||||||", "1", 0, std::numeric_limits<double>::quiet_NaN()));
    CHECK(decodeState("|||||||||||||||", "2", 0, 4)->position == 1);
}

void commands() {
    CHECK(parseCommand("  sampler_play 1\r\n") == "sampler_play 1");
    CHECK(parseCommand(R"( { "cmd" : "load \"D:\\音乐\\\u66f2\ud83c\udfa7.mp3\"" } )") ==
          R"(load "D:\音乐\曲🎧.mp3")");
    CHECK(parseCommand(std::string(512, 'a')));
    CHECK(!parseCommand(std::string(513, 'a')));
    CHECK(!parseCommand(std::string("a\0b", 3)));
    for (const char* bad : {"", " ", "\xff", "a\nb", "{", "[]", R"({"cmd":1})", R"({"cmd":"x"}bad)",
             R"({"cmd":"\ud800"})", R"({"cmd":"\u0000"})", R"({"cmd":"\n"})", R"({"cmd":""})",
             R"({"cmd":"x","cmd":"y"})", R"({"wrong":"play"})"}) CHECK(!parseCommand(bad));
}

void scheduling() {
    PushSchedule schedule(1000ms);
    TrackState s;
    auto t = PushSchedule::Clock::now();
    CHECK(schedule.due(s, t));
    schedule.sent(s, t);
    CHECK(!schedule.due(s, t + 999ms));
    CHECK(schedule.due(s, t + 1000ms));
    s.position = .01;
    CHECK(schedule.due(s, t + 1ms));
    schedule.sent(s, t + 1ms);
    s.playing = true;
    CHECK(schedule.due(s, t + 2ms));
}

void udp() {
    UdpTransport tx, rx;
    CHECK(tx.port() != rx.port());
    CHECK(!rx.receive(10));
    CHECK(tx.send(rx.port(), "日语🎧"));
    CHECK(rx.receive(500) == "日语🎧");
    CHECK(tx.send(rx.port(), std::string(513, 'x')));
    CHECK(!rx.receive(500));
    CHECK(tx.send(rx.port(), std::string(512, 'x')));
    CHECK(rx.receive(500) == std::string(512, 'x'));
    CHECK(!tx.send(rx.port(), std::string(65508, 'x')));
    bool exclusive = false;
    try { UdpTransport duplicate(rx.port()); }
    catch (const std::system_error&) { exclusive = true; }
    CHECK(exclusive);
}

void logs() {
    TempDir dir;
    Logger logger({true, dir.path});
    const auto log = dir.path / "backend.log";
    logger.log("hello");
    CHECK(read(dir.path / "bridge.log").find("hello") != std::string::npos);
    logger.backend(std::string(Logger::maxBytes, 'x'));
    logger.backend("after");
    CHECK(fs::file_size(dir.path / "backend.log.1") == Logger::maxBytes);
    CHECK(read(log) == "after");
    Logger disabled({false, dir.path});
    disabled.backend("discard");
    CHECK(read(log) == "after");
}

int main(int argc, char** argv) try {
    CHECK(argc == 2);
    const std::string name = argv[1];
    if (name == "config") config();
    else if (name == "json") json();
    else if (name == "commands") commands();
    else if (name == "scheduling") scheduling();
    else if (name == "udp") udp();
    else if (name == "logs") logs();
    else CHECK(false);
    return 0;
} catch (const std::exception& e) {
    std::cerr << e.what() << '\n';
    return 1;
}
