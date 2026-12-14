import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "firebaseConfig";

function getSignInError(error) {
  switch (error?.code) {
    case "auth/invalid-email": return "이메일 형식을 확인해주세요.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found": return "이메일 또는 비밀번호를 확인해주세요.";
    case "auth/too-many-requests": return "로그인 시도가 제한됐습니다. 잠시 후 다시 시도해주세요.";
    case "auth/network-request-failed": return "네트워크 연결을 확인하고 다시 시도해주세요.";
    case "auth/operation-not-allowed": return "현재 이메일 로그인이 허용되지 않습니다. Firebase 인증 설정을 확인해주세요.";
    default: return "로그인에 실패했습니다. 잠시 후 다시 시도해주세요.";
  }
}

/** Existing Firebase email/password auth, followed by the admin UID check in TwoWeeksAdminPage. */
export default function AdminSignIn({ firebaseUser }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (loading) return;
    if (!email.trim() || !password) {
      setError("이메일과 비밀번호를 입력해주세요.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      // Do not navigate or declare success here. The parent verifies that the
      // newly authenticated Firebase UID actually has admin access.
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword("");
    } catch (signInError) {
      setError(getSignInError(signInError));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f1eb] px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-solid border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
        <img src="/logo/2weeks_logo.png" alt="2WEEKS" className="h-10 w-[138px] object-contain" />
        <h1 className="mt-6 text-2xl font-black tracking-tight text-zinc-950">운영관리 로그인</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-600">
          {firebaseUser ? "현재 계정에 관리자 권한이 없습니다. 관리자 계정으로 로그인해주세요." : "관리자 이메일과 비밀번호를 입력해주세요."}
        </p>
        <form onSubmit={handleSubmit} className="mt-6 grid gap-4">
          <label className="grid gap-1.5 text-sm font-bold text-zinc-700">
            이메일
            <input type="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }}
              autoComplete="username" autoCapitalize="off" spellCheck={false} required
              className="h-12 w-full rounded-lg border border-solid border-zinc-300 bg-white px-3 font-normal text-zinc-950 focus:border-blue-500 focus:outline-none" placeholder="이메일 주소" />
          </label>
          <label className="grid gap-1.5 text-sm font-bold text-zinc-700">
            비밀번호
            <input type="password" value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }}
              autoComplete="current-password" required
              className="h-12 w-full rounded-lg border border-solid border-zinc-300 bg-white px-3 font-normal text-zinc-950 focus:border-blue-500 focus:outline-none" placeholder="비밀번호" />
          </label>
          {error ? <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{error}</p> : null}
          <button type="submit" disabled={loading} className="h-12 w-full rounded-lg bg-zinc-950 text-sm font-bold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60">
            {loading ? "로그인 중..." : "관리자 로그인"}
          </button>
        </form>
      </div>
    </main>
  );
}
