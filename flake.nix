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
        browserOpen = if pkgs.stdenv.hostPlatform.isDarwin then "open" else "xdg-open";
      in {
        default = pkgs.mkShellNoCC {
          packages = [
            pkgs.nodejs_24
            pkgs.rsync
            (pkgs.writeShellScriptBin "serve" ''exec npm run dev -- "$@"'')
            (pkgs.writeShellScriptBin "deploy" "exec npm run deploy")
            (pkgs.writeShellScriptBin "deploy-linode" ''exec npm run deploy-linode -- "$@"'')
            (pkgs.writeShellScriptBin "activate-linode" ''exec npm run activate-linode -- "$@"'')
            (pkgs.writeShellScriptBin "publish-linode" ''exec npm run publish-linode -- "$@"'')
            (pkgs.writeShellScriptBin "dashboard" ''
              exec ssh -N -o ExitOnForwardFailure=yes -o PermitLocalCommand=yes \
                -o 'LocalCommand=${browserOpen} http://127.0.0.1:17890/' \
                -L 127.0.0.1:17890:127.0.0.1:17890 d@d2fn.com
            '')
          ];
        };
      });
  };
}
