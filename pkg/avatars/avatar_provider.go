package avatars

import "github.com/mayswind/TakaGelo/pkg/models"

// AvatarProvider is user avatar provider interface
type AvatarProvider interface {
	NeedAvatarToken() bool
	GetAvatarUrl(user *models.User) string
}
