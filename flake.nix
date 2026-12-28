{
  description = "Gaia development environment";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
  };

  outputs =
    { nixpkgs, ... }:
    let
      # Nixpkgs 26.11+ dropped x86_64-darwin.
      systems = [
        "aarch64-darwin"
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems =
        f:
        nixpkgs.lib.genAttrs systems (
          system:
          f {
            pkgs = nixpkgs.legacyPackages.${system};
          }
        );
    in
    {
      devShells = forAllSystems (
        { pkgs }:
        {
          default = pkgs.mkShell {
            packages = with pkgs; [
              # Native build tools: cmake builds wasmtime-c-api-impl (tree-sitter's wasm feature).
              cmake
              pkg-config
              curl

              # Project toolchains matching package.json and rust-toolchain.toml.
              nodejs_26
              pnpm_10
              rustup
            ];
          };
        }
      );
    };
}
