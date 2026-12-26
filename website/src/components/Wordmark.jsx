import wordmark from '../assets/nexuno-wordmark.png';

export default function Wordmark({ height }) {
  return <img src={wordmark} alt="NEXUNO" width={Math.round(height * 656 / 113)} height={height} />;
}
