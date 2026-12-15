import { useI18n } from './i18n';
import './sap-comparison.css';

export default function SapComparison({ legacy, onSwitch }: { legacy: boolean; onSwitch: () => void }) {
  const vi = useI18n().locale === 'vi';
  const rows = [
    [vi ? 'Lịch thi' : 'Availability', vi ? 'Kết thúc 16/11/2026' : 'Retired Nov 16, 2026', vi ? 'Từ 17/11/2026' : 'Since Nov 17, 2026'],
    [vi ? 'Cấu trúc' : 'Format', vi ? '75 câu · 180 phút' : '75 questions · 180 min', vi ? '75 câu · 180 phút' : '75 questions · 180 min'],
    [vi ? 'Tính điểm' : 'Scoring', vi ? '65 câu · Đỗ từ 750' : '65 scored · Pass at 750', vi ? '65 câu · Đỗ từ 750' : '65 scored · Pass at 750'],
    [vi ? 'Trọng số' : 'Weights', vi ? 'Tổ chức 26% · Giải pháp mới 29% · Cải tiến 25% · Di chuyển 20%' : 'Organization 26% · New solutions 29% · Improvement 25% · Migration 20%',
      vi ? 'Kiến trúc 25% · Bảo mật 25% · Chi phí 15% · Khả năng phục hồi và di chuyển 15% · Vận hành 20%' : 'Architecture 25% · Security 25% · Cost 15% · Resilience and migration 15% · Operations 20%'],
    [vi ? 'Ôn tập' : 'Study focus', vi ? 'Ôn nền tảng mạng, đa tài khoản và khôi phục thảm họa.' : 'Review networking, multi-account design and disaster recovery.',
      vi ? 'Bổ sung Bedrock, kiểm soát AI, thử lỗi với FIS và tự động hóa DevSecOps.' : 'Add Bedrock, AI governance, failure testing with FIS and DevSecOps automation.'],
  ];
  return <section className="sap-compare" aria-label="SAP-C02 / SAP-C03">
    <div className="sap-overview">
      <div>
        <h2>{legacy ? vi ? 'Đã có đề SAP-C03' : 'SAP-C03 is available' : vi ? 'SAP-C03 · Phiên bản hiện hành' : 'SAP-C03 · Current exam'}</h2>
        <p>{legacy
          ? vi ? 'AWS đã ngừng thi SAP-C02. Bạn vẫn có thể luyện đề cũ hoặc chuyển sang SAP-C03.' : 'AWS has retired SAP-C02. Keep reviewing these sets or switch to SAP-C03.'
          : vi ? 'Bản thử nghiệm gồm 4 đề thi thử và 4 bộ luyện tập. Mỗi đề thi thử có 65 câu tính điểm và 10 câu thử nghiệm.' : 'Pilot bank with 4 mock exams and 4 practice sets. Each mock has 65 scored questions and 10 unscored questions.'}</p>
      </div>
      {legacy && <button type="button" className="secondary" onClick={onSwitch}>{vi ? 'Xem đề SAP-C03' : 'View SAP-C03 sets'} →</button>}
    </div>
    <details open={!legacy}>
      <summary>{vi ? 'So sánh SAP-C02 và SAP-C03' : 'Compare SAP-C02 and SAP-C03'}</summary>
      <table>
        <thead><tr><th scope="col">{vi ? 'Tiêu chí' : 'Topic'}</th><th scope="col">SAP-C02</th><th scope="col">SAP-C03</th></tr></thead>
        <tbody>{rows.map(([name, old, current]) => <tr key={name}><th scope="row">{name}</th><td>{old}</td><td>{current}</td></tr>)}</tbody>
      </table>
      <a href="https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/sap-03-comparison.html" target="_blank" rel="noreferrer">{vi ? 'Xem thay đổi chính thức từ AWS' : 'Read the AWS change guide'} ↗</a>
    </details>
  </section>;
}
