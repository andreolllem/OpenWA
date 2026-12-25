import { Controller, Get, Post, Put, Delete, Param, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiBody } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength } from 'class-validator';
import { SessionService } from '../session/session.service';

// DTOs
class CreateGroupDto {
  name: string;
  participants: string[];
}

class ParticipantsDto {
  participants: string[];
}

class GroupSubjectDto {
  subject: string;
}

class GroupDescriptionDto {
  description: string;
}

// Com regras: o ValidationPipe global (forbidNonWhitelisted) recusa campo sem decorador.
class ResolveMentionsDto {
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  names: string[];
}

class MemberSendDto {
  @IsString()
  @MaxLength(60)
  name: string;

  @IsString()
  @MaxLength(4000)
  text: string;
}

class MemberNameDto {
  @IsString()
  @MaxLength(60)
  name: string;
}

class SaveCardDto {
  @IsString()
  @MaxLength(32)
  token: string;

  @IsString()
  @MaxLength(60)
  name: string;
}

class MemberImageDto {
  @IsString()
  @MaxLength(60)
  name: string;

  @IsString()
  @MaxLength(7_000_000)
  base64: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  caption?: string;
}

class MemberMatchDto {
  @IsString()
  @MaxLength(80)
  chatId: string;
}

@ApiTags('groups')
@Controller('sessions/:sessionId/groups')
export class GroupController {
  constructor(private readonly sessionService: SessionService) {}

  @Get()
  @ApiOperation({ summary: 'Get all groups for a session' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiResponse({ status: 200, description: 'List of groups' })
  async findAll(@Param('sessionId') sessionId: string) {
    const engine = this.getEngine(sessionId);
    return engine.getGroups();
  }

  @Get(':groupId')
  @ApiOperation({ summary: 'Get detailed group info' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'groupId', description: 'Group ID (e.g., 120363xxx@g.us)' })
  @ApiResponse({ status: 200, description: 'Group details with participants' })
  @ApiResponse({ status: 404, description: 'Group not found' })
  async findOne(@Param('sessionId') sessionId: string, @Param('groupId') groupId: string) {
    const engine = this.getEngine(sessionId);
    const group = await engine.getGroupInfo(groupId);
    if (!group) {
      throw new Error(`Group ${groupId} not found`);
    }
    return group;
  }

  @Post(':groupId/mentions/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Find group participants by name (no numbers returned)' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'groupId', description: 'Group ID (e.g., 120363xxx@g.us)' })
  @ApiBody({ type: ResolveMentionsDto })
  async resolveMentions(
    @Param('sessionId') sessionId: string,
    @Param('groupId') groupId: string,
    @Body() dto: ResolveMentionsDto,
  ) {
    const engine = this.getEngine(sessionId);
    const names = Array.isArray(dto?.names) ? dto.names.filter((n) => typeof n === 'string' && n.trim()).map((n) => n.slice(0, 60)) : [];
    if (!engine.resolveGroupMentions) throw new Error('Mentions not supported by this engine');
    return { results: await engine.resolveGroupMentions(groupId, names) };
  }

  @Post(':groupId/members/send-text')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Private message to a group participant found by name (no numbers returned)' })
  @ApiBody({ type: MemberSendDto })
  async sendToMember(@Param('sessionId') sessionId: string, @Param('groupId') groupId: string, @Body() dto: MemberSendDto) {
    const engine = this.getEngine(sessionId);
    if (!engine.sendTextToGroupMember) throw new Error('Member messages not supported by this engine');
    const name = String(dto?.name ?? '').trim();
    const text = String(dto?.text ?? '').trim();
    if (!name || !text) throw new Error('name and text are required');
    return engine.sendTextToGroupMember(groupId, name, text);
  }

  @Post(':groupId/members/send-image')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Private image (JPEG) to a group participant found by name (no numbers returned)' })
  @ApiBody({ type: MemberImageDto })
  async sendImageToMember(@Param('sessionId') sessionId: string, @Param('groupId') groupId: string, @Body() dto: MemberImageDto) {
    const engine = this.getEngine(sessionId);
    if (!engine.sendImageToGroupMember) throw new Error('Member messages not supported by this engine');
    const name = String(dto?.name ?? '').trim();
    if (!name || !dto?.base64) throw new Error('name and base64 are required');
    return engine.sendImageToGroupMember(groupId, name, { mimetype: 'image/jpeg', data: dto.base64, filename: 'imagem.jpg', caption: dto.caption });
  }

  @Post(':groupId/members/match')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Is this private chat a participant of the group? (only the name is returned)' })
  @ApiBody({ type: MemberMatchDto })
  async matchMember(@Param('sessionId') sessionId: string, @Param('groupId') groupId: string, @Body() dto: MemberMatchDto) {
    const engine = this.getEngine(sessionId);
    if (!engine.matchGroupMember) throw new Error('Member match not supported by this engine');
    return engine.matchGroupMember(groupId, String(dto?.chatId ?? ''));
  }

  @Post(':groupId/members/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Find a team member by name: group participants plus saved team contacts (name and status only)' })
  @ApiBody({ type: MemberNameDto })
  async resolveMember(@Param('sessionId') sessionId: string, @Param('groupId') groupId: string, @Body() dto: MemberNameDto) {
    const engine = this.getEngine(sessionId);
    if (!engine.resolveTeamMember) throw new Error('Team members not supported by this engine');
    return engine.resolveTeamMember(groupId, String(dto?.name ?? ''));
  }

  @Post(':groupId/members/save-card')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Save a contact card received in the last 30 min as a team member (status only)' })
  @ApiBody({ type: SaveCardDto })
  async saveCard(@Param('sessionId') sessionId: string, @Body() dto: SaveCardDto) {
    const engine = this.getEngine(sessionId);
    if (!engine.saveTeamCard) throw new Error('Team contacts not supported by this engine');
    return engine.saveTeamCard(String(dto?.token ?? ''), String(dto?.name ?? '').trim());
  }

  @Post(':groupId/members/remove-contact')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a saved team contact by name' })
  @ApiBody({ type: MemberNameDto })
  async removeContact(@Param('sessionId') sessionId: string, @Body() dto: MemberNameDto) {
    const engine = this.getEngine(sessionId);
    if (!engine.removeTeamContact) throw new Error('Team contacts not supported by this engine');
    return engine.removeTeamContact(String(dto?.name ?? '').trim());
  }

  @Post()
  @ApiOperation({ summary: 'Create a new group' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiBody({ type: CreateGroupDto })
  @ApiResponse({ status: 201, description: 'Group created' })
  async create(@Param('sessionId') sessionId: string, @Body() dto: CreateGroupDto) {
    const engine = this.getEngine(sessionId);
    return engine.createGroup(dto.name, dto.participants);
  }

  @Post(':groupId/participants')
  @ApiOperation({ summary: 'Add participants to a group' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'groupId', description: 'Group ID' })
  @ApiBody({ type: ParticipantsDto })
  @ApiResponse({ status: 200, description: 'Participants added' })
  @HttpCode(HttpStatus.OK)
  async addParticipants(
    @Param('sessionId') sessionId: string,
    @Param('groupId') groupId: string,
    @Body() dto: ParticipantsDto,
  ) {
    const engine = this.getEngine(sessionId);
    await engine.addParticipants(groupId, dto.participants);
    return { success: true, message: 'Participants added' };
  }

  @Delete(':groupId/participants')
  @ApiOperation({ summary: 'Remove participants from a group' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'groupId', description: 'Group ID' })
  @ApiBody({ type: ParticipantsDto })
  @ApiResponse({ status: 200, description: 'Participants removed' })
  async removeParticipants(
    @Param('sessionId') sessionId: string,
    @Param('groupId') groupId: string,
    @Body() dto: ParticipantsDto,
  ) {
    const engine = this.getEngine(sessionId);
    await engine.removeParticipants(groupId, dto.participants);
    return { success: true, message: 'Participants removed' };
  }

  @Post(':groupId/participants/promote')
  @ApiOperation({ summary: 'Promote participants to admin' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'groupId', description: 'Group ID' })
  @ApiBody({ type: ParticipantsDto })
  @ApiResponse({ status: 200, description: 'Participants promoted' })
  @HttpCode(HttpStatus.OK)
  async promoteParticipants(
    @Param('sessionId') sessionId: string,
    @Param('groupId') groupId: string,
    @Body() dto: ParticipantsDto,
  ) {
    const engine = this.getEngine(sessionId);
    await engine.promoteParticipants(groupId, dto.participants);
    return { success: true, message: 'Participants promoted to admin' };
  }

  @Post(':groupId/participants/demote')
  @ApiOperation({ summary: 'Demote participants from admin' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'groupId', description: 'Group ID' })
  @ApiBody({ type: ParticipantsDto })
  @ApiResponse({ status: 200, description: 'Participants demoted' })
  @HttpCode(HttpStatus.OK)
  async demoteParticipants(
    @Param('sessionId') sessionId: string,
    @Param('groupId') groupId: string,
    @Body() dto: ParticipantsDto,
  ) {
    const engine = this.getEngine(sessionId);
    await engine.demoteParticipants(groupId, dto.participants);
    return { success: true, message: 'Participants demoted from admin' };
  }

  @Put(':groupId/subject')
  @ApiOperation({ summary: 'Change group name/subject' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'groupId', description: 'Group ID' })
  @ApiBody({ type: GroupSubjectDto })
  @ApiResponse({ status: 200, description: 'Subject updated' })
  async setSubject(
    @Param('sessionId') sessionId: string,
    @Param('groupId') groupId: string,
    @Body() dto: GroupSubjectDto,
  ) {
    const engine = this.getEngine(sessionId);
    await engine.setGroupSubject(groupId, dto.subject);
    return { success: true, message: 'Group subject updated' };
  }

  @Put(':groupId/description')
  @ApiOperation({ summary: 'Change group description' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'groupId', description: 'Group ID' })
  @ApiBody({ type: GroupDescriptionDto })
  @ApiResponse({ status: 200, description: 'Description updated' })
  async setDescription(
    @Param('sessionId') sessionId: string,
    @Param('groupId') groupId: string,
    @Body() dto: GroupDescriptionDto,
  ) {
    const engine = this.getEngine(sessionId);
    await engine.setGroupDescription(groupId, dto.description);
    return { success: true, message: 'Group description updated' };
  }

  @Post(':groupId/leave')
  @ApiOperation({ summary: 'Leave a group' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'groupId', description: 'Group ID' })
  @ApiResponse({ status: 200, description: 'Left the group' })
  @HttpCode(HttpStatus.OK)
  async leave(@Param('sessionId') sessionId: string, @Param('groupId') groupId: string) {
    const engine = this.getEngine(sessionId);
    await engine.leaveGroup(groupId);
    return { success: true, message: 'Left the group' };
  }

  // ========== Gap Quick Wins: Invite Link ==========

  @Get(':groupId/invite-code')
  @ApiOperation({ summary: 'Get group invite code/link' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'groupId', description: 'Group ID' })
  @ApiResponse({ status: 200, description: 'Group invite code' })
  async getInviteCode(@Param('sessionId') sessionId: string, @Param('groupId') groupId: string) {
    const engine = this.getEngine(sessionId);
    const inviteCode = await engine.getGroupInviteCode(groupId);
    return {
      inviteCode,
      inviteLink: `https://chat.whatsapp.com/${inviteCode}`,
    };
  }

  @Post(':groupId/invite-code/revoke')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke group invite code and generate new one' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'groupId', description: 'Group ID' })
  @ApiResponse({ status: 200, description: 'New invite code generated' })
  async revokeInviteCode(@Param('sessionId') sessionId: string, @Param('groupId') groupId: string) {
    const engine = this.getEngine(sessionId);
    const newCode = await engine.revokeGroupInviteCode(groupId);
    return {
      inviteCode: newCode,
      inviteLink: `https://chat.whatsapp.com/${newCode}`,
      message: 'Invite code revoked and new one generated',
    };
  }

  private getEngine(sessionId: string) {
    const engine = this.sessionService.getEngine(sessionId);
    if (!engine) {
      throw new Error('Session is not started');
    }
    return engine;
  }
}
