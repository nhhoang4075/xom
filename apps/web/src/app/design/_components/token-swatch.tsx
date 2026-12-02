export type TokenSwatchProps = {
  value: string;
  backdrop: string;
};

export function TokenSwatch({ value, backdrop }: TokenSwatchProps) {
  return (
    <span className="catalog-swatch-backdrop" style={{ background: backdrop }}>
      <span className="catalog-swatch" style={{ background: value }} />
    </span>
  );
}
