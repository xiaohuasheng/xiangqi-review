#include <jni.h>
#include "src/attacks.h"
#include "src/engine.h"
#include "src/uci.h"
#include <mutex>
#include <sstream>

using namespace Stockfish;

struct Variation {
    std::string pv;
    int score;
    bool mate;
};

static std::string utf(JNIEnv* env, jstring value) {
    const char* chars = env->GetStringUTFChars(value, nullptr);
    std::string text(chars);
    env->ReleaseStringUTFChars(value, chars);
    return text;
}
extern "C" JNIEXPORT jstring JNICALL
Java_com_xhs_xiangqireview_Review_analyze(JNIEnv* env, jclass, jstring fen, jstring weightPath,
                                          jstring history, jstring choices, jint count, jint ms) {
    static std::mutex mutex;
    std::lock_guard lock(mutex);
    try {
        static std::once_flag prepared;
        std::call_once(prepared, [] {
            Attacks::init();
            Position::init();
        });
        static auto engine = std::make_unique<Engine>(std::filesystem::path(utf(env, weightPath)));
        std::istringstream stream(utf(env, history));
        std::vector<std::string> moves;
        std::string move;
        while (stream >> move) moves.push_back(move);
        if (auto error = engine->set_position(utf(env, fen), moves)) return nullptr;
        engine->search_clear();
        std::istringstream option("name MultiPV value " + std::to_string(count));
        engine->get_options().setoption(option);
        std::map<int, std::map<usize, Variation>> depths;
        bool terminal = false;
        engine->set_on_start([] {});
        engine->set_on_iter([](const Engine::InfoIter&) {});
        engine->set_on_bestmove([](std::string_view, std::string_view) {});
        engine->set_on_verify_network([](std::string_view) {});
        engine->set_on_update_no_moves([&](const Engine::InfoShort&) { terminal = true; });
        engine->set_on_update_full([&](const Engine::InfoFull& info) {
            if (!info.bound.empty() || info.pv.empty()) return;
            bool mate = info.score.is<Score::Mate>();
            int score;
            if (mate) {
                int plies = info.score.get<Score::Mate>().plies;
                score = (plies > 0 ? plies + 1 : plies) / 2;
            } else
                score = info.score.get<Score::InternalUnits>().value;
            depths[info.depth][info.multiPV] = {std::string(info.pv), score, mate};
        });
        Search::LimitsType limits;
        limits.startTime = now();
        limits.movetime = ms;
        std::istringstream candidates(utf(env, choices));
        while (candidates >> move) limits.searchmoves.push_back(move);
        engine->go(limits);
        engine->wait_for_search_finished();
        if (terminal) return env->NewStringUTF("{\"lines\":[]}");
        // 某些局面合法着法不足三个，取候选数最完整的最新深度。
        auto best = depths.end();
        for (auto i = depths.begin(); i != depths.end(); ++i)
            if (best == depths.end() || i->second.size() >= best->second.size()) best = i;
        if (best == depths.end()) return nullptr;
        std::ostringstream result;
        result << "{\"lines\":[";
        bool first = true;
        for (auto& [rank, v] : best->second) {
            if (!first) result << ",";
            first = false;
            result << "{\"score\":" << v.score << ",\"mate\":" << (v.mate ? "true" : "false")
                   << ",\"pv\":\"" << v.pv << "\"}";
        }
        result << "]}";
        return env->NewStringUTF(result.str().c_str());
    } catch (const std::exception&) {
        return nullptr;
    }
}
