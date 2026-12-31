{
  description = "Development shell for d2fn.com";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { nixpkgs, ... }: {
    devShells = nixpkgs.lib.genAttrs [
      "aarch64-darwin"
      "x86_64-darwin"
      "aarch64-linux"
      "x86_64-linux"
    ] (system:
      let
        pkgs = nixpkgs.legacyPackages.${system};
      in {
        default = pkgs.mkShellNoCC {
          packages = [
            pkgs.nodejs_24
            pkgs.rsync
            (pkgs.writeShellScriptBin "serve" ''exec npm run dev -- "$@"'')
            (pkgs.writeShellScriptBin "deploy" "exec npm run deploy")
            (pkgs.writeShellScriptBin "deploy-linode" ''exec npm run deploy-linode -- "$@"'')
          ];
        };
      });
  };
}
