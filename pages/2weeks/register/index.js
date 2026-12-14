import Head from "next/head";
import TwoWeeksRegister from "components/TwoWeeksRegister";

export default function TwoWeeksRegisterPage() {
  return (
    <>
      <Head>
        <title>무료 회원가입 · 소개받기 | 투윅스</title>
        <meta
          name="description"
          content="만나기 편한 지역과 시간을 고르고, 본인확인 후 소개 프로필을 접수하세요. MBTI·관심사·상대 선호는 나중에 선택할 수 있어요."
        />
      </Head>
      <TwoWeeksRegister />
    </>
  );
}
